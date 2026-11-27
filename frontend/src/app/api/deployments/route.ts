import * as fs from "node:fs";
import * as path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

interface PublicDeploymentPayload {
  network: string;
  chainId: number;
  explorerUrl: string;
  tusd8Address: string;
  isMockToken: boolean;
  contracts: {
    identityRegistry: string;
    reputationRegistry: string;
    validationRegistry: string;
    agentVault: string;
    escrowCourt: string;
  };
}

export async function GET() {
  const defaultExplorer =
    process.env.NEXT_PUBLIC_AEVUM_EXPLORER_URL || "https://explorer-test.qday.info";
  const defaultTusd8 =
    process.env.NEXT_PUBLIC_TUSD8_ADDRESS ||
    "0x456569838f1d43009A91ebA4263147Afd7233483";
  const defaultChainId = Number.parseInt(
    process.env.NEXT_PUBLIC_AEVUM_CHAIN_ID || "44005",
    10
  );

  let payload: PublicDeploymentPayload = {
    network: "aevumTestnet",
    chainId: Number.isFinite(defaultChainId) ? defaultChainId : 44005,
    explorerUrl: defaultExplorer,
    tusd8Address: defaultTusd8,
    isMockToken: false,
    contracts: {
      identityRegistry: process.env.NEXT_PUBLIC_IDENTITY_REGISTRY_ADDRESS || "",
      reputationRegistry: process.env.NEXT_PUBLIC_REPUTATION_REGISTRY_ADDRESS || "",
      validationRegistry: process.env.NEXT_PUBLIC_VALIDATION_REGISTRY_ADDRESS || "",
      agentVault: process.env.NEXT_PUBLIC_AGENT_VAULT_ADDRESS || "",
      escrowCourt: process.env.NEXT_PUBLIC_ESCROW_COURT_ADDRESS || "",
    },
  };

  try {
    const candidates = [
      path.resolve(process.cwd(), "../deployments.json"),
      path.resolve(process.cwd(), "deployments.json"),
    ];

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const raw = JSON.parse(fs.readFileSync(candidate, "utf8")) as Partial<{
          network: string;
          chainId: number;
          explorerUrl: string;
          tusd8Address: string;
          isMockToken: boolean;
          contracts: Partial<PublicDeploymentPayload["contracts"]>;
        }>;

        payload = {
          network: raw.network || payload.network,
          chainId: typeof raw.chainId === "number" ? raw.chainId : payload.chainId,
          explorerUrl: raw.explorerUrl || payload.explorerUrl,
          tusd8Address: raw.tusd8Address || payload.tusd8Address,
          isMockToken: Boolean(raw.isMockToken),
          contracts: {
            identityRegistry:
              payload.contracts.identityRegistry ||
              raw.contracts?.identityRegistry ||
              "",
            reputationRegistry:
              payload.contracts.reputationRegistry ||
              raw.contracts?.reputationRegistry ||
              "",
            validationRegistry:
              payload.contracts.validationRegistry ||
              raw.contracts?.validationRegistry ||
              "",
            agentVault:
              payload.contracts.agentVault || raw.contracts?.agentVault || "",
            escrowCourt:
              payload.contracts.escrowCourt || raw.contracts?.escrowCourt || "",
          },
        };
        break;
      }
    }
  } catch {
    // Fall back safely to public env defaults
  }

  return NextResponse.json(payload);
}

