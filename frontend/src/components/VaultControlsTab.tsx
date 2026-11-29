"use client";

import React, { useState } from "react";
import { ethers } from "ethers";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldOff,
  Unlock,
  XCircle,
} from "lucide-react";
import {
  AEVUM_NETWORK,
  decodeClientError,
  ERC20_ABI,
  sanitizeExternalUrl,
  shortHash,
  VAULT_ABI,
  type DeploymentManifestPublic,
} from "@/lib/aevum";
import { fetchVaultSession, type VaultSessionPolicyResponse } from "@/lib/api";

interface VaultControlsTabProps {
  walletAddress: string | null;
  manifest: DeploymentManifestPublic;
  getSigner: () => Promise<ethers.Signer>;
  onStatusToast: (
    kind: "success" | "error" | "info",
    title: string,
    detail: string
  ) => void;
  onRefreshBalances: () => Promise<void>;
}

interface QueuedRequestView {
  requestId: string;
  sessionKey: string;
  seller: string;
  amount: string;
  criteriaHash: string;
  createdAt: number;
  status: number;
}

const APPROVAL_LABELS: Record<number, string> = {
  0: "Not Found",
  1: "Pending Human Approval",
  2: "Approved & Funded",
  3: "Rejected",
};

export function VaultControlsTab({
  walletAddress,
  manifest,
  getSigner,
  onStatusToast,
  onRefreshBalances,
}: VaultControlsTabProps) {
  const [sessionKeyInput, setSessionKeyInput] = useState(
    "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
  );
  const [policy, setPolicy] = useState<VaultSessionPolicyResponse | null>(null);
  const [loadingPolicy, setLoadingPolicy] = useState(false);

  // Deposit form
  const [depositAmount, setDepositAmount] = useState("100");
  const [depositStep, setDepositStep] = useState<string>("");

  // Session Policy form
  const [maxPerTx, setMaxPerTx] = useState("25");
  const [dailyLimit, setDailyLimit] = useState("100");
  const [approvalThreshold, setApprovalThreshold] = useState("50");
  const [minScore, setMinScore] = useState("70");
  const [expiryHours, setExpiryHours] = useState("24");
  const [escrowOnly, setEscrowOnly] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  // HITL Approval Queue
  const [requestIdInput, setRequestIdInput] = useState("");
  const [queuedReq, setQueuedReq] = useState<QueuedRequestView | null>(null);
  const [rejectReason, setRejectReason] = useState("Exceeds discretionary budget");

  const explorerBase = manifest.explorerUrl || AEVUM_NETWORK.explorerUrl;
  const vaultAddress = manifest.contracts.agentVault;

  const inspectPolicy = async () => {
    if (!ethers.isAddress(sessionKeyInput)) {
      onStatusToast("error", "Invalid Address", "Enter a valid 0x session key address.");
      return;
    }
    setLoadingPolicy(true);
    try {
      const data = await fetchVaultSession(sessionKeyInput);
      setPolicy(data);
    } catch {
      // Fallback directly to public RPC if backend is offline or unconfigured
      try {
        if (!ethers.isAddress(vaultAddress)) {
          throw new Error("AevumAgentVault address is not configured.");
        }
        const provider = new ethers.JsonRpcProvider(AEVUM_NETWORK.rpcUrl);
        const vault = new ethers.Contract(vaultAddress, VAULT_ABI, provider);
        const [raw, rem, frozen] = await Promise.all([
          vault.sessionPolicies(sessionKeyInput) as Promise<
            [bigint, bigint, bigint, bigint, bigint, bigint, bigint, boolean, boolean]
          >,
          vault.getRemainingDailyAllowance(sessionKeyInput) as Promise<bigint>,
          vault.vaultFrozen() as Promise<boolean>,
        ]);
        const decimals = AEVUM_NETWORK.tusd8Decimals;
        setPolicy({
          sessionKey: sessionKeyInput,
          maxAmountPerTx: ethers.formatUnits(raw[0], decimals),
          dailySpendLimit: ethers.formatUnits(raw[1], decimals),
          humanApprovalThreshold: ethers.formatUnits(raw[2], decimals),
          spentInCurrentWindow: ethers.formatUnits(raw[3], decimals),
          windowStart: Number(raw[4]),
          expiresAt: Number(raw[5]),
          minCounterpartyScore: Number(raw[6]),
          restrictToEscrowOnly: Boolean(raw[7]),
          active: Boolean(raw[8]),
          remainingDailyAllowance: ethers.formatUnits(rem, decimals),
          vaultFrozen: Boolean(frozen),
        });
      } catch (innerErr) {
        const decoded = decodeClientError(innerErr);
        onStatusToast("error", decoded.title, decoded.message);
      }
    } finally {
      setLoadingPolicy(false);
    }
  };

  const handleDeposit = async () => {
    if (!ethers.isAddress(vaultAddress)) {
      onStatusToast("error", "Missing Vault", "Configure AevumAgentVault address first.");
      return;
    }
    setSubmitting(true);
    try {
      const signer = await getSigner();
      const amountRaw = ethers.parseUnits(depositAmount, AEVUM_NETWORK.tusd8Decimals);
      const token = new ethers.Contract(manifest.tusd8Address, ERC20_ABI, signer);
      const vault = new ethers.Contract(vaultAddress, VAULT_ABI, signer);

      const ownerAddr = await signer.getAddress();
      const allowance = (await token.allowance(ownerAddr, vaultAddress)) as bigint;
      if (allowance < amountRaw) {
        setDepositStep("1/2 Approving tUSD8...");
        const appTx = (await token.approve(vaultAddress, amountRaw)) as ethers.TransactionResponse;
        await appTx.wait();
      }

      setDepositStep("2/2 Depositing into Vault...");
      const depTx = (await vault.depositToken(
        manifest.tusd8Address,
        amountRaw
      )) as ethers.TransactionResponse;
      const receipt = await depTx.wait();
      setLastTxHash(receipt?.hash ?? depTx.hash);
      setDepositStep("");
      await onRefreshBalances();
      onStatusToast(
        "success",
        "Vault Funded",
        `Deposited ${depositAmount} tUSD8 into AevumAgentVault.`
      );
    } catch (err) {
      setDepositStep("");
      const decoded = decodeClientError(err);
      onStatusToast("error", decoded.title, decoded.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfigureSession = async () => {
    if (!ethers.isAddress(vaultAddress) || !ethers.isAddress(sessionKeyInput)) {
      onStatusToast("error", "Invalid Input", "Provide valid Vault and Session Key addresses.");
      return;
    }
    setSubmitting(true);
    try {
      const signer = await getSigner();
      const vault = new ethers.Contract(vaultAddress, VAULT_ABI, signer);
      const dec = AEVUM_NETWORK.tusd8Decimals;
      const expiresAt =
        Math.floor(Date.now() / 1000) + Math.max(1, Number(expiryHours)) * 3600;

      const tx = (await vault.configureSessionKey(
        sessionKeyInput,
        ethers.parseUnits(maxPerTx, dec),
        ethers.parseUnits(dailyLimit, dec),
        ethers.parseUnits(approvalThreshold || "0", dec),
        BigInt(expiresAt),
        Number(minScore),
        escrowOnly
      )) as ethers.TransactionResponse;
      const receipt = await tx.wait();
      setLastTxHash(receipt?.hash ?? tx.hash);
      onStatusToast(
        "success",
        "Scoped Session Key Issued",
        `Configured ${sessionKeyInput.slice(0, 8)}... with ${dailyLimit} tUSD8 daily cap.`
      );
      await inspectPolicy();
    } catch (err) {
      const decoded = decodeClientError(err);
      onStatusToast("error", decoded.title, decoded.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevokeKillSwitch = async () => {
    if (!ethers.isAddress(vaultAddress) || !ethers.isAddress(sessionKeyInput)) {
      onStatusToast("error", "Invalid Input", "Provide valid Vault and Session Key addresses.");
      return;
    }
    setSubmitting(true);
    try {
      const signer = await getSigner();
      const vault = new ethers.Contract(vaultAddress, VAULT_ABI, signer);
      const tx = (await vault.revokeSessionKey(sessionKeyInput)) as ethers.TransactionResponse;
      const receipt = await tx.wait();
      setLastTxHash(receipt?.hash ?? tx.hash);
      onStatusToast(
        "success",
        "Kill-Switch Executed",
        `Session key ${sessionKeyInput.slice(0, 8)}... is immediately revoked on-chain.`
      );
      await inspectPolicy();
    } catch (err) {
      const decoded = decodeClientError(err);
      onStatusToast("error", decoded.title, decoded.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleFreeze = async (freeze: boolean) => {
    if (!ethers.isAddress(vaultAddress)) {
      onStatusToast("error", "Missing Vault", "Configure AevumAgentVault address first.");
      return;
    }
    setSubmitting(true);
    try {
      const signer = await getSigner();
      const vault = new ethers.Contract(vaultAddress, VAULT_ABI, signer);
      const tx = (await vault.setVaultFrozen(freeze)) as ethers.TransactionResponse;
      const receipt = await tx.wait();
      setLastTxHash(receipt?.hash ?? tx.hash);
      onStatusToast(
        "success",
        freeze ? "Vault Frozen" : "Vault Unfrozen",
        freeze
          ? "Emergency freeze activated across all agent sessions."
          : "Vault unfrozen and ready for scoped operations."
      );
      await inspectPolicy();
    } catch (err) {
      const decoded = decodeClientError(err);
      onStatusToast("error", decoded.title, decoded.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleInspectRequest = async () => {
    if (!/^0x[0-9a-fA-F]{64}$/.test(requestIdInput) || !ethers.isAddress(vaultAddress)) {
      onStatusToast("error", "Invalid Request ID", "Enter a valid 32-byte 0x requestId.");
      return;
    }
    try {
      const provider = new ethers.JsonRpcProvider(AEVUM_NETWORK.rpcUrl);
      const vault = new ethers.Contract(vaultAddress, VAULT_ABI, provider);
      const raw = (await vault.getQueuedRequest(requestIdInput)) as {
        requestId: string;
        sessionKey: string;
        seller: string;
        amount: bigint;
        criteriaHash: string;
        createdAt: bigint;
        status: bigint;
      };
      setQueuedReq({
        requestId: raw.requestId,
        sessionKey: raw.sessionKey,
        seller: raw.seller,
        amount: ethers.formatUnits(raw.amount, AEVUM_NETWORK.tusd8Decimals),
        criteriaHash: raw.criteriaHash,
        createdAt: Number(raw.createdAt),
        status: Number(raw.status),
      });
    } catch (err) {
      const decoded = decodeClientError(err);
      onStatusToast("error", decoded.title, decoded.message);
    }
  };

  const handleApprovalDecision = async (approve: boolean) => {
    if (!queuedReq || !ethers.isAddress(vaultAddress)) return;
    setSubmitting(true);
    try {
      const signer = await getSigner();
      const vault = new ethers.Contract(vaultAddress, VAULT_ABI, signer);
      const tx = approve
        ? ((await vault.approveQueuedPayment(queuedReq.requestId)) as ethers.TransactionResponse)
        : ((await vault.rejectQueuedPayment(
            queuedReq.requestId,
            rejectReason
          )) as ethers.TransactionResponse);
      const receipt = await tx.wait();
      setLastTxHash(receipt?.hash ?? tx.hash);
      onStatusToast(
        "success",
        approve ? "Queued Payment Approved" : "Queued Payment Rejected",
        approve
          ? `Approved ${queuedReq.amount} tUSD8 escrow funding.`
          : `Rejected request ${shortHash(queuedReq.requestId)}.`
      );
      await handleInspectRequest();
      await inspectPolicy();
    } catch (err) {
      const decoded = decodeClientError(err);
      onStatusToast("error", decoded.title, decoded.message);
    } finally {
      setSubmitting(false);
    }
  };

  const spentNum = policy ? Number.parseFloat(policy.spentInCurrentWindow) : 0;
  const limitNum = policy ? Math.max(0.0001, Number.parseFloat(policy.dailySpendLimit)) : 100;
  const spentPct = Math.min(100, Math.round((spentNum / limitNum) * 100));

  return (
    <div className="space-y-6">
      {/* Top Telemetry Banner */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">
              Agent Session Key Telemetry &amp; Daily tUSD8 Allowance
            </h2>
            <p className="text-xs text-slate-400">
              Inspect live on-chain least-privilege caps enforced by{" "}
              <span className="font-mono text-cyan-300">AevumAgentVault</span>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={sessionKeyInput}
              onChange={(e) => setSessionKeyInput(e.target.value.trim())}
              placeholder="Agent Session Key 0x..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-200 focus:border-cyan-500 focus:outline-none sm:w-80"
            />
            <button
              type="button"
              onClick={() => void inspectPolicy()}
              disabled={loadingPolicy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingPolicy ? "animate-spin" : ""}`} />
              Inspect Policy
            </button>
          </div>
        </div>

        {policy && (
          <div className="mt-5 space-y-4 border-t border-slate-800 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  policy.active && !policy.vaultFrozen
                    ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                    : "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30"
                }`}
              >
                {policy.vaultFrozen
                  ? "Vault Frozen"
                  : policy.active
                    ? "Session Active"
                    : "Revoked / Inactive"}
              </span>
              <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-300">
                Max Per Tx: <strong className="text-white">{policy.maxAmountPerTx} tUSD8</strong>
              </span>
              <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-300">
                HITL Threshold:{" "}
                <strong className="text-amber-300">{policy.humanApprovalThreshold} tUSD8</strong>
              </span>
              <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-300">
                Min ERC-8004 Score:{" "}
                <strong className="text-cyan-300">{policy.minCounterpartyScore}/100</strong>
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-300">
                <Clock className="h-3 w-3" />
                Expires:{" "}
                {policy.expiresAt > 0
                  ? new Date(policy.expiresAt * 1000).toLocaleString()
                  : "Unset"}
              </span>
            </div>

            <div>
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="text-slate-400">
                  Rolling 24h Spend:{" "}
                  <strong className="text-white">{policy.spentInCurrentWindow}</strong> /{" "}
                  {policy.dailySpendLimit} tUSD8
                </span>
                <span className="font-semibold text-cyan-300">
                  Remaining: {policy.remainingDailyAllowance} tUSD8
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all"
                  style={{ width: `${spentPct}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Controls Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Configure Scoped Session Key */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">
              Issue / Update Scoped Session Key
            </h3>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Max Per Tx (tUSD8)
              </label>
              <input
                type="text"
                value={maxPerTx}
                onChange={(e) => setMaxPerTx(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Daily Spend Limit (tUSD8)
              </label>
              <input
                type="text"
                value={dailyLimit}
                onChange={(e) => setDailyLimit(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Human Approval Above (tUSD8)
              </label>
              <input
                type="text"
                value={approvalThreshold}
                onChange={(e) => setApprovalThreshold(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Min Seller ERC-8004 Score (0–100)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={minScore}
                onChange={(e) => setMinScore(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                Session Expiry (Hours)
              </label>
              <input
                type="number"
                min={1}
                value={expiryHours}
                onChange={(e) => setExpiryHours(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={escrowOnly}
                  onChange={(e) => setEscrowOnly(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-cyan-500"
                />
                Restrict to Escrow Only
              </label>
            </div>
          </div>

          <button
            type="button"
            disabled={!walletAddress || submitting}
            onClick={() => void handleConfigureSession()}
            className="w-full rounded-xl bg-cyan-500 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
          >
            {walletAddress ? "Sign & Configure Session Key" : "Connect Wallet to Configure"}
          </button>
        </div>

        {/* Deposit & Emergency Kill-Switch */}
        <div className="space-y-6">
          {/* Fund Vault */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">
              Fund Smart Vault with tUSD8
            </h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
                placeholder="100"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={!walletAddress || submitting}
                onClick={() => void handleDeposit()}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {depositStep || "Deposit tUSD8"}
              </button>
            </div>
          </div>

          {/* Emergency Kill-Switch */}
          <div className="rounded-2xl border border-rose-500/30 bg-rose-950/20 p-5 space-y-3">
            <div className="flex items-center gap-2 text-rose-300">
              <ShieldAlert className="h-5 w-5" />
              <h3 className="text-sm font-semibold">
                Emergency Sovereignty &amp; Kill-Switch Controls
              </h3>
            </div>
            <p className="text-xs text-slate-300">
              Instantly revoke a compromised agent session key or freeze the entire vault in one
              transaction.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={!walletAddress || submitting}
                onClick={() => void handleRevokeKillSwitch()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-rose-500 disabled:opacity-50"
              >
                <ShieldOff className="h-4 w-4" />
                Instant Revoke Session
              </button>
              <button
                type="button"
                disabled={!walletAddress || submitting}
                onClick={() => void handleToggleFreeze(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
              >
                <Lock className="h-3.5 w-3.5" />
                Freeze Vault
              </button>
              <button
                type="button"
                disabled={!walletAddress || submitting}
                onClick={() => void handleToggleFreeze(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <Unlock className="h-3.5 w-3.5" />
                Unfreeze
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Human-in-the-Loop Approval Inbox */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Human-in-the-Loop (HITL) Approval Inbox
            </h3>
            <p className="text-xs text-slate-400">
              High-value tUSD8 escrows exceeding the autonomous threshold wait here for explicit
              owner sign-off (24h TTL).
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={requestIdInput}
              onChange={(e) => setRequestIdInput(e.target.value.trim())}
              placeholder="Queued requestId (0x...)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none sm:w-80"
            />
            <button
              type="button"
              onClick={() => void handleInspectRequest()}
              className="rounded-lg bg-slate-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-700"
            >
              Inspect
            </button>
          </div>
        </div>

        {queuedReq && (
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1 text-xs">
                <p className="font-mono text-slate-300">
                  Request: {shortHash(queuedReq.requestId)}
                </p>
                <p className="text-slate-400">
                  Seller: <span className="font-mono text-slate-200">{queuedReq.seller}</span>
                </p>
                <p className="text-slate-400">
                  Amount:{" "}
                  <strong className="text-amber-300">{queuedReq.amount} tUSD8</strong> &bull;
                  Status:{" "}
                  <strong className="text-white">
                    {APPROVAL_LABELS[queuedReq.status] ?? "Unknown"}
                  </strong>
                </p>
              </div>

              {queuedReq.status === 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Rejection reason"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                  />
                  <button
                    type="button"
                    disabled={!walletAddress || submitting}
                    onClick={() => void handleApprovalDecision(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve &amp; Fund
                  </button>
                  <button
                    type="button"
                    disabled={!walletAddress || submitting}
                    onClick={() => void handleApprovalDecision(false)}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {lastTxHash && (
          <div className="flex items-center justify-between rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-4 py-2.5 text-xs text-cyan-200">
            <span>Last On-Chain Transaction Confirmed: {shortHash(lastTxHash)}</span>
            <a
              href={sanitizeExternalUrl(`${explorerBase}/tx/${lastTxHash}`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-cyan-300 hover:underline"
            >
              View on Aevum Explorer <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

