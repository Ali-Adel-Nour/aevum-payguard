import hre from "hardhat";
import * as fs from "node:fs";
import * as path from "node:path";

interface DeploymentManifest {
  network: string;
  chainId: number;
  explorerUrl: string;
  validatorAddress: string;
  feeRecipient: string;
  protocolFeeBps: number;
  contracts: {
    identityRegistry: string;
    reputationRegistry: string;
    validationRegistry: string;
    escrowCourt: string;
    agentVault: string;
  };
}

async function verifyOne(
  name: string,
  address: string,
  constructorArguments: unknown[],
  explorerUrl: string
) {
  console.log(`\n🔍 Verifying ${name} at ${address}...`);
  try {
    await hre.run("verify:verify", {
      address,
      constructorArguments,
    });
    console.log(`✅ Verified ${name}: ${explorerUrl}/address/${address}#code`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/already verified/i.test(msg)) {
      console.log(`ℹ️  ${name} already verified: ${explorerUrl}/address/${address}#code`);
    } else {
      console.error(`❌ Verification failed for ${name}: ${msg}`);
      throw err;
    }
  }
}

async function main() {
  const manifestPath = path.resolve(__dirname, "../../deployments.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(
      "deployments.json not found. Run `npm run deploy:aevum` first."
    );
  }

  const manifest = JSON.parse(
    fs.readFileSync(manifestPath, "utf8")
  ) as DeploymentManifest;

  if (manifest.network !== "aevumTestnet") {
    throw new Error(
      `deployments.json currently points to '${manifest.network}'. Deploy to live Aevum Testnet first via: npm run deploy:aevum`
    );
  }

  const explorerUrl =
    manifest.explorerUrl || "https://explorer-test.qday.info";
  const { contracts } = manifest;

  console.log("===============================================================");
  console.log("  Aevum PayGuard — Blockscout Contract Verification");
  console.log("===============================================================");

  await verifyOne(
    "AevumIdentityRegistry",
    contracts.identityRegistry,
    [],
    explorerUrl
  );
  await verifyOne(
    "AevumReputationRegistry",
    contracts.reputationRegistry,
    [contracts.identityRegistry],
    explorerUrl
  );
  await verifyOne(
    "AevumValidationRegistry",
    contracts.validationRegistry,
    [],
    explorerUrl
  );
  await verifyOne(
    "AevumEscrowCourt",
    contracts.escrowCourt,
    [
      contracts.identityRegistry,
      contracts.reputationRegistry,
      contracts.validationRegistry,
      manifest.validatorAddress,
      manifest.feeRecipient,
      manifest.protocolFeeBps,
    ],
    explorerUrl
  );
  await verifyOne(
    "AevumAgentVault",
    contracts.agentVault,
    [
      manifest.feeRecipient,
      contracts.reputationRegistry,
      contracts.escrowCourt,
    ],
    explorerUrl
  );

  console.log("\n🎉 All 5 contracts verified on Aevum Blockscout Explorer!");
}

main().catch((err) => {
  console.error("Verification halted:", err);
  process.exit(1);
});

