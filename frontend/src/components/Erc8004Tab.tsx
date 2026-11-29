"use client";

import React, { useState } from "react";
import { ethers } from "ethers";
import { Award, BadgeCheck, ExternalLink, Search, UserPlus } from "lucide-react";
import {
  AEVUM_NETWORK,
  decodeClientError,
  IDENTITY_ABI,
  REPUTATION_ABI,
  sanitizeExternalUrl,
  type DeploymentManifestPublic,
} from "@/lib/aevum";
import { fetchAgentReputation, type AgentReputationProfile } from "@/lib/api";

interface Erc8004TabProps {
  walletAddress: string | null;
  manifest: DeploymentManifestPublic;
  getSigner: () => Promise<ethers.Signer>;
  onStatusToast: (
    kind: "success" | "error" | "info",
    title: string,
    detail: string
  ) => void;
}

export function Erc8004Tab({
  walletAddress,
  manifest,
  getSigner,
  onStatusToast,
}: Erc8004TabProps) {
  const [lookupAddr, setLookupAddr] = useState(
    "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
  );
  const [profile, setProfile] = useState<AgentReputationProfile | null>(null);
  const [loading, setLoading] = useState(false);

  const [agentUri, setAgentUri] = useState("ipfs://aevum-payguard-agent-card-v1.json");
  const [registering, setRegistering] = useState(false);
  const [regTxHash, setRegTxHash] = useState<string | null>(null);

  const explorerBase = manifest.explorerUrl || AEVUM_NETWORK.explorerUrl;
  const idAddr = manifest.contracts.identityRegistry;
  const repAddr = manifest.contracts.reputationRegistry;

  const handleLookup = async () => {
    if (!ethers.isAddress(lookupAddr)) {
      onStatusToast("error", "Invalid Address", "Enter a valid 0x agent address.");
      return;
    }
    setLoading(true);
    try {
      const data = await fetchAgentReputation(lookupAddr);
      setProfile(data);
    } catch {
      try {
        if (!ethers.isAddress(idAddr) || !ethers.isAddress(repAddr)) {
          throw new Error("ERC-8004 registry addresses are not configured.");
        }
        const provider = new ethers.JsonRpcProvider(AEVUM_NETWORK.rpcUrl);
        const idContract = new ethers.Contract(idAddr, IDENTITY_ABI, provider);
        const repContract = new ethers.Contract(repAddr, REPUTATION_ABI, provider);

        const [[score, total], agentId] = await Promise.all([
          repContract.getScoreByAddress(lookupAddr) as Promise<[bigint, bigint]>,
          idContract.primaryAgentIdOf(lookupAddr) as Promise<bigint>,
        ]);

        let uri: string | undefined;
        let positiveCount = 0;
        let negativeCount = 0;
        let count = Number(total);

        if (agentId > 0n) {
          uri = (await idContract.tokenURI(agentId).catch(() => undefined)) as
            | string
            | undefined;
          const summary = (await repContract.getSummary(agentId)) as [
            bigint,
            bigint,
            bigint,
            bigint,
          ];
          count = Number(summary[1]);
          positiveCount = Number(summary[2]);
          negativeCount = Number(summary[3]);
        }

        setProfile({
          agentAddress: ethers.getAddress(lookupAddr),
          agentId: agentId > 0n ? agentId.toString() : undefined,
          agentURI: uri,
          averageScore: Number(score),
          totalFeedback: count,
          positiveCount,
          negativeCount,
        });
      } catch (innerErr) {
        const decoded = decodeClientError(innerErr);
        onStatusToast("error", decoded.title, decoded.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterIdentity = async () => {
    if (!ethers.isAddress(idAddr)) {
      onStatusToast("error", "Missing Registry", "Configure ERC-8004 Identity address.");
      return;
    }
    if (!agentUri.trim()) {
      onStatusToast("error", "Empty URI", "Provide an AgentCard metadata URI.");
      return;
    }
    setRegistering(true);
    try {
      const signer = await getSigner();
      const idContract = new ethers.Contract(idAddr, IDENTITY_ABI, signer);
      const tx = (await idContract.register(agentUri.trim())) as ethers.TransactionResponse;
      const receipt = await tx.wait();
      setRegTxHash(receipt?.hash ?? tx.hash);
      onStatusToast(
        "success",
        "Soulbound Agent Passport Minted",
        "Registered your non-transferable ERC-8004 Identity on-chain."
      );
      if (walletAddress) {
        setLookupAddr(walletAddress);
      }
    } catch (err) {
      const decoded = decodeClientError(err);
      onStatusToast("error", decoded.title, decoded.message);
    } finally {
      setRegistering(false);
    }
  };

  const gateEligible = profile ? profile.averageScore >= 70 : false;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Lookup Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Award className="h-5 w-5 text-cyan-400" />
          <h2 className="text-sm font-semibold text-white">
            ERC-8004 Agent Reputation &amp; Identity Inspector
          </h2>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={lookupAddr}
            onChange={(e) => setLookupAddr(e.target.value.trim())}
            placeholder="0x Seller Agent Address..."
            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleLookup()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            <Search className="h-3.5 w-3.5" />
            {loading ? "Querying..." : "Inspect"}
          </button>
        </div>

        {profile && (
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BadgeCheck className="h-4 w-4 text-cyan-400" />
                <span className="text-xs font-semibold text-white">
                  {profile.agentId
                    ? `Soulbound Agent ID #${profile.agentId}`
                    : "Unregistered Address"}
                </span>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  gateEligible
                    ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                    : "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30"
                }`}
              >
                Vault 70+ Gate: {gateEligible ? "ELIGIBLE" : "BLOCKED"}
              </span>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs">
                <span className="text-slate-400">On-Chain Score</span>
                <strong className="text-white">{profile.averageScore} / 100</strong>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full ${
                    gateEligible ? "bg-emerald-400" : "bg-rose-400"
                  }`}
                  style={{ width: `${Math.min(100, profile.averageScore)}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
              <div className="rounded-lg bg-slate-900 p-2">
                <p className="text-slate-400">Total</p>
                <p className="font-bold text-white">{profile.totalFeedback}</p>
              </div>
              <div className="rounded-lg bg-slate-900 p-2">
                <p className="text-slate-400">Positive</p>
                <p className="font-bold text-emerald-300">{profile.positiveCount}</p>
              </div>
              <div className="rounded-lg bg-slate-900 p-2">
                <p className="text-slate-400">Negative</p>
                <p className="font-bold text-rose-300">{profile.negativeCount}</p>
              </div>
            </div>

            {profile.agentURI && (
              <p className="truncate font-mono text-[11px] text-slate-400">
                AgentCard URI: {profile.agentURI}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Register Soulbound Passport */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4">
        <div className="flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-emerald-400" />
          <h2 className="text-sm font-semibold text-white">
            Mint Soulbound ERC-8004 Agent Identity
          </h2>
        </div>

        <p className="text-xs leading-relaxed text-slate-400">
          Registers your wallet in <span className="font-mono text-slate-200">AevumIdentityRegistry</span>{" "}
          with a non-transferable ERC-721 passport so reputation cannot be cloned or sold across
          sybil addresses.
        </p>

        <div>
          <label className="mb-1 block text-xs text-slate-400">
            AgentCard Metadata URI (IPFS / HTTPS)
          </label>
          <input
            type="text"
            value={agentUri}
            onChange={(e) => setAgentUri(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <button
          type="button"
          disabled={!walletAddress || registering}
          onClick={() => void handleRegisterIdentity()}
          className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          {registering
            ? "Minting Identity..."
            : walletAddress
              ? "Register Soulbound Identity"
              : "Connect Wallet to Register"}
        </button>

        {regTxHash && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            <span>Passport Registered!</span>
            <a
              href={sanitizeExternalUrl(`${explorerBase}/tx/${regTxHash}`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold hover:underline"
            >
              View Tx <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

