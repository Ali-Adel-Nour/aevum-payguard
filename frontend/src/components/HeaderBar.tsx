"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import {
  AEVUM_NETWORK,
  sanitizeExternalUrl,
  shortAddress,
  type ContractAddresses,
  type DeploymentManifestPublic,
} from "@/lib/aevum";
import type { BackendHealth } from "@/lib/api";

interface HeaderBarProps {
  walletAddress: string | null;
  walletChainId: number | null;
  tqdayBalance: string;
  tusd8Balance: string;
  backendHealth: BackendHealth | null;
  backendOnline: boolean;
  manifest: DeploymentManifestPublic;
  connecting: boolean;
  onUpdateContracts: (contracts: ContractAddresses) => void;
  onConnectWallet: () => Promise<void>;
  onSwitchNetwork: () => Promise<void>;
}

export function HeaderBar({
  walletAddress,
  walletChainId,
  tqdayBalance,
  tusd8Balance,
  backendHealth,
  backendOnline,
  manifest,
  connecting,
  onUpdateContracts,
  onConnectWallet,
  onSwitchNetwork,
}: HeaderBarProps) {
  const [showContracts, setShowContracts] = useState(false);
  const [draft, setDraft] = useState<ContractAddresses>(manifest.contracts);

  const isCorrectChain = walletChainId === manifest.chainId;
  const explorerBase = manifest.explorerUrl || AEVUM_NETWORK.explorerUrl;

  const handleOpenContracts = () => {
    setDraft(manifest.contracts);
    setShowContracts((prev) => !prev);
  };

  return (
    <header className="border-b border-slate-800/80 bg-slate-950/80 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                  Aevum PayGuard
                </h1>
                <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-300">
                  Chain {manifest.chainId}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Scoped Agent Vault &bull; ERC-8004 Reputation &bull; Prompt-Firewall tUSD8 Escrow
              </p>
            </div>
          </div>

          {/* Live Status & Wallet Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Backend health pill */}
            <div
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                backendOnline
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-300"
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>
                Judge API: {backendOnline ? "Online" : "Offline"}
                {backendHealth?.llmEnabled ? " (Gemini)" : backendOnline ? " (Deterministic)" : ""}
              </span>
            </div>

            {/* Chain pill or switch */}
            {walletAddress && !isCorrectChain && (
              <button
                type="button"
                onClick={() => void onSwitchNetwork()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Switch to Aevum ({manifest.chainId})
              </button>
            )}

            {walletAddress && isCorrectChain && (
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Aevum Testnet</span>
              </div>
            )}

            {/* Balances */}
            {walletAddress && (
              <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs">
                <span className="text-slate-400">
                  <strong className="text-slate-100">{tqdayBalance}</strong> tQDAY
                </span>
                <span className="text-slate-700">|</span>
                <span className="text-slate-400">
                  <strong className="text-cyan-300">{tusd8Balance}</strong> tUSD8
                </span>
              </div>
            )}

            {/* Connect Wallet */}
            <button
              type="button"
              onClick={() => void onConnectWallet()}
              disabled={connecting}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-60"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>
                {connecting
                  ? "Connecting..."
                  : walletAddress
                    ? shortAddress(walletAddress)
                    : "Connect Wallet"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenContracts}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-slate-600 hover:text-white"
            >
              <span>Contracts</span>
              {showContracts ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Deployed Contracts Drawer */}
        {showContracts && (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Active Contract Addresses ({manifest.network}) &bull; tUSD8:{" "}
                <a
                  href={sanitizeExternalUrl(`${explorerBase}/address/${manifest.tusd8Address}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-cyan-400 hover:underline"
                >
                  {manifest.tusd8Address}
                </a>
              </p>
              <button
                type="button"
                onClick={() => {
                  onUpdateContracts(draft);
                  setShowContracts(false);
                }}
                className="rounded-md bg-emerald-500/20 px-3 py-1 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30"
              >
                Apply Overrides
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {(
                [
                  ["agentVault", "AevumAgentVault"],
                  ["escrowCourt", "AevumEscrowCourt"],
                  ["identityRegistry", "ERC-8004 Identity"],
                  ["reputationRegistry", "ERC-8004 Reputation"],
                  ["validationRegistry", "ERC-8004 Validation"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-medium text-slate-400">
                      {label}
                    </label>
                    {draft[key] && (
                      <a
                        href={sanitizeExternalUrl(`${explorerBase}/address/${draft[key]}`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[11px] text-cyan-400 hover:underline"
                      >
                        Explorer <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                  <input
                    type="text"
                    value={draft[key]}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, [key]: e.target.value.trim() }))
                    }
                    placeholder="0x..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

