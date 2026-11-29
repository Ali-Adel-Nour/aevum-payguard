"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ethers } from "ethers";
import {
  Award,
  FileCheck2,
  FlaskConical,
  KeyRound,
  X,
} from "lucide-react";
import {
  AEVUM_NETWORK,
  decodeClientError,
  ERC20_ABI,
  switchToAevumTestnet,
  type ContractAddresses,
  type DeploymentManifestPublic,
  type Eip1193Provider,
} from "@/lib/aevum";
import {
  fetchAudits,
  fetchHealth,
  type AuditRecord,
  type BackendHealth,
} from "@/lib/api";
import { AuditVerifierTab } from "@/components/AuditVerifierTab";
import { Erc8004Tab } from "@/components/Erc8004Tab";
import { HeaderBar } from "@/components/HeaderBar";
import { ScenarioRunnerTab } from "@/components/ScenarioRunnerTab";
import { VaultControlsTab } from "@/components/VaultControlsTab";

type ActiveTab = "scenarios" | "vault" | "erc8004" | "audits";

interface ToastState {
  kind: "success" | "error" | "info";
  title: string;
  detail: string;
}

const DEFAULT_MANIFEST: DeploymentManifestPublic = {
  network: "aevumTestnet",
  chainId: AEVUM_NETWORK.chainId,
  explorerUrl: AEVUM_NETWORK.explorerUrl,
  tusd8Address: AEVUM_NETWORK.tusd8Address,
  isMockToken: false,
  contracts: {
    identityRegistry: "",
    reputationRegistry: "",
    validationRegistry: "",
    agentVault: "",
    escrowCourt: "",
  },
};

export function DashboardClient() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("scenarios");
  const [manifest, setManifest] =
    useState<DeploymentManifestPublic>(DEFAULT_MANIFEST);
  const [backendHealth, setBackendHealth] = useState<BackendHealth | null>(
    null
  );
  const [backendOnline, setBackendOnline] = useState(false);

  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [tqdayBalance, setTqdayBalance] = useState("0.00");
  const [tusd8Balance, setTusd8Balance] = useState("0.00");
  const [connecting, setConnecting] = useState(false);

  const [audits, setAudits] = useState<AuditRecord[]>([]);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback(
    (kind: "success" | "error" | "info", title: string, detail: string) => {
      setToast({ kind, title, detail });
    },
    []
  );

  const loadInitialState = useCallback(async () => {
    try {
      const depRes = await fetch("/api/deployments");
      if (depRes.ok) {
        const depData = (await depRes.json()) as DeploymentManifestPublic;
        setManifest(depData);
      }
    } catch {
      // Keep defaults
    }

    try {
      const health = await fetchHealth();
      setBackendHealth(health);
      setBackendOnline(Boolean(health.ok));
    } catch {
      setBackendOnline(false);
    }

    try {
      const auditResp = await fetchAudits();
      setAudits(auditResp.audits ?? []);
    } catch {
      // Backend might be offline
    }
  }, []);

  useEffect(() => {
    void loadInitialState();
  }, [loadInitialState]);

  const getEthereum = (): Eip1193Provider | null => {
    if (typeof window === "undefined") return null;
    const w = window as unknown as { ethereum?: Eip1193Provider };
    return w.ethereum ?? null;
  };

  const refreshWalletBalances = useCallback(
    async (addr?: string) => {
      const eth = getEthereum();
      const targetAddr = addr || walletAddress;
      if (!eth || !targetAddr) return;

      try {
        const provider = new ethers.BrowserProvider(
          eth as unknown as ethers.Eip1193Provider
        );
        const [net, nativeBal] = await Promise.all([
          provider.getNetwork(),
          provider.getBalance(targetAddr),
        ]);
        setWalletChainId(Number(net.chainId));
        setTqdayBalance(
          Number.parseFloat(ethers.formatEther(nativeBal)).toFixed(4)
        );

        const tokenAddr = manifest.tusd8Address || AEVUM_NETWORK.tusd8Address;
        if (ethers.isAddress(tokenAddr)) {
          const code = await provider.getCode(tokenAddr);
          if (code !== "0x") {
            const token = new ethers.Contract(tokenAddr, ERC20_ABI, provider);
            const bal = (await token.balanceOf(targetAddr)) as bigint;
            setTusd8Balance(
              Number.parseFloat(
                ethers.formatUnits(bal, AEVUM_NETWORK.tusd8Decimals)
              ).toFixed(2)
            );
          } else {
            setTusd8Balance("0.00");
          }
        }
      } catch {
        // Ignore transient wallet read issues
      }
    },
    [manifest.tusd8Address, walletAddress]
  );

  const handleConnectWallet = async () => {
    const eth = getEthereum();
    if (!eth) {
      showToast(
        "error",
        "No EVM Wallet Found",
        "Install MetaMask or an EVM-compatible browser wallet to sign transactions on Aevum Testnet."
      );
      return;
    }
    setConnecting(true);
    try {
      const accounts = (await eth.request({
        method: "eth_requestAccounts",
      })) as string[];
      if (accounts[0]) {
        const checksummed = ethers.getAddress(accounts[0]);
        setWalletAddress(checksummed);
        await refreshWalletBalances(checksummed);
        showToast(
          "success",
          "Wallet Connected",
          `Connected as ${checksummed}`
        );
      }
    } catch (err) {
      const decoded = decodeClientError(err);
      showToast("error", decoded.title, decoded.message);
    } finally {
      setConnecting(false);
    }
  };

  const handleSwitchNetwork = async () => {
    const eth = getEthereum();
    if (!eth) return;
    try {
      await switchToAevumTestnet(
        eth,
        manifest.chainId,
        AEVUM_NETWORK.rpcUrl,
        manifest.explorerUrl
      );
      await refreshWalletBalances();
      showToast(
        "success",
        "Network Switched",
        `Connected to QDay Aevum Testnet (Chain ID ${manifest.chainId}).`
      );
    } catch (err) {
      const decoded = decodeClientError(err);
      showToast("error", decoded.title, decoded.message);
    }
  };

  const getSigner = async (): Promise<ethers.Signer> => {
    const eth = getEthereum();
    if (!eth) {
      throw new Error("No browser wallet connected.");
    }
    const provider = new ethers.BrowserProvider(
      eth as unknown as ethers.Eip1193Provider
    );
    return provider.getSigner();
  };

  const handleUpdateContracts = (contracts: ContractAddresses) => {
    setManifest((prev) => ({ ...prev, contracts }));
    showToast(
      "info",
      "Contract Overrides Applied",
      "Updated active registry, vault, and escrow addresses for this session."
    );
  };

  const refreshAudits = async () => {
    try {
      const data = await fetchAudits();
      setAudits(data.audits ?? []);
    } catch {
      showToast("error", "Backend Unreachable", "Could not fetch audit records.");
    }
  };

  const tabs: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: "scenarios",
      label: "Live Scenario Runner",
      icon: <FlaskConical className="h-4 w-4" />,
    },
    {
      id: "vault",
      label: "Vault & Kill-Switch",
      icon: <KeyRound className="h-4 w-4" />,
    },
    {
      id: "erc8004",
      label: "ERC-8004 Identity & Score",
      icon: <Award className="h-4 w-4" />,
    },
    {
      id: "audits",
      label: `Audit Verifier (${audits.length})`,
      icon: <FileCheck2 className="h-4 w-4" />,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <HeaderBar
        walletAddress={walletAddress}
        walletChainId={walletChainId}
        tqdayBalance={tqdayBalance}
        tusd8Balance={tusd8Balance}
        backendHealth={backendHealth}
        backendOnline={backendOnline}
        manifest={manifest}
        connecting={connecting}
        onUpdateContracts={handleUpdateContracts}
        onConnectWallet={handleConnectWallet}
        onSwitchNetwork={handleSwitchNetwork}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 space-y-6">
        {/* Status Banner / Toast */}
        {toast && (
          <div
            className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
              toast.kind === "success"
                ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                : toast.kind === "error"
                  ? "border-rose-500/40 bg-rose-950/30 text-rose-200"
                  : "border-cyan-500/40 bg-cyan-950/30 text-cyan-200"
            }`}
          >
            <div>
              <p className="font-bold">{toast.title}</p>
              <p className="mt-0.5 opacity-90">{toast.detail}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded p-1 hover:bg-white/10"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <nav className="flex flex-wrap gap-2 rounded-2xl border border-slate-800 bg-slate-900/60 p-1.5">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition sm:flex-none ${
                  active
                    ? "bg-cyan-500 text-slate-950 shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active View */}
        {activeTab === "scenarios" && (
          <ScenarioRunnerTab
            walletAddress={walletAddress}
            manifest={manifest}
            onAuditCreated={(record) =>
              setAudits((prev) => [
                record,
                ...prev.filter((r) => r.dealId !== record.dealId),
              ])
            }
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === "vault" && (
          <VaultControlsTab
            walletAddress={walletAddress}
            manifest={manifest}
            getSigner={getSigner}
            onStatusToast={showToast}
            onRefreshBalances={() => refreshWalletBalances()}
          />
        )}

        {activeTab === "erc8004" && (
          <Erc8004Tab
            walletAddress={walletAddress}
            manifest={manifest}
            getSigner={getSigner}
            onStatusToast={showToast}
          />
        )}

        {activeTab === "audits" && (
          <AuditVerifierTab
            audits={audits}
            explorerUrl={manifest.explorerUrl || AEVUM_NETWORK.explorerUrl}
            onRefreshAudits={refreshAudits}
          />
        )}
      </main>
    </div>
  );
}

