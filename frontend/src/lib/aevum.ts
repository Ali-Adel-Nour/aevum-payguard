import { ethers } from "ethers";

export const AEVUM_NETWORK = {
  name: "QDay Aevum Testnet",
  chainId: Number.parseInt(
    process.env.NEXT_PUBLIC_AEVUM_CHAIN_ID || "44005",
    10
  ),
  chainIdHex: "0xABE5",
  rpcUrl: process.env.NEXT_PUBLIC_AEVUM_RPC_URL || "https://rpc-test.qday.info",
  explorerUrl:
    process.env.NEXT_PUBLIC_AEVUM_EXPLORER_URL || "https://explorer-test.qday.info",
  nativeSymbol: "tQDAY",
  nativeDecimals: 18,
  tusd8Address:
    process.env.NEXT_PUBLIC_TUSD8_ADDRESS ||
    "0x456569838f1d43009A91ebA4263147Afd7233483",
  tusd8Decimals: 6,
} as const;

export interface ContractAddresses {
  identityRegistry: string;
  reputationRegistry: string;
  validationRegistry: string;
  agentVault: string;
  escrowCourt: string;
}

export interface DeploymentManifestPublic {
  network: string;
  chainId: number;
  explorerUrl: string;
  tusd8Address: string;
  isMockToken: boolean;
  contracts: ContractAddresses;
}

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, listener: (...args: unknown[]) => void): void;
  removeListener?(event: string, listener: (...args: unknown[]) => void): void;
}

export const ERC20_ABI = [
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
] as const;

export const IDENTITY_ABI = [
  "function register(string agentURI) returns (uint256 agentId)",
  "function primaryAgentIdOf(address owner) view returns (uint256)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "error EmptyAgentURI()",
  "error UnauthorizedAgentOperator()",
  "error AgentDoesNotExist(uint256 agentId)",
  "error AgentIdentitySoulbound()",
] as const;

export const REPUTATION_ABI = [
  "function getScoreByAddress(address agent) view returns (uint8 score, uint256 totalFeedback)",
  "function getSummary(uint256 agentId) view returns (int128 averageScore, uint256 count, uint256 positiveCount, uint256 negativeCount)",
  "error UnauthorizedCourt()",
  "error SelfFeedbackForbidden()",
] as const;

export const VAULT_ABI = [
  "function owner() view returns (address)",
  "function vaultFrozen() view returns (bool)",
  "function sessionPolicies(address sessionKey) view returns (uint128 maxAmountPerTx, uint128 dailySpendLimit, uint128 humanApprovalThreshold, uint128 spentInCurrentWindow, uint64 windowStart, uint64 expiresAt, uint8 minCounterpartyScore, bool restrictToEscrowOnly, bool active)",
  "function getRemainingDailyAllowance(address sessionKey) view returns (uint256)",
  "function getQueuedRequest(bytes32 requestId) view returns (tuple(bytes32 requestId, address sessionKey, bytes32 dealSalt, address seller, address token, uint256 amount, uint256 durationSeconds, string criteriaHash, uint64 createdAt, uint8 status))",
  "function depositToken(address token, uint256 amount)",
  "function configureSessionKey(address sessionKey, uint128 maxAmountPerTx, uint128 dailySpendLimit, uint128 humanApprovalThreshold, uint64 expiresAt, uint8 minCounterpartyScore, bool restrictToEscrowOnly)",
  "function revokeSessionKey(address sessionKey)",
  "function setVaultFrozen(bool frozen)",
  "function approveQueuedPayment(bytes32 requestId) returns (bytes32 dealId)",
  "function rejectQueuedPayment(bytes32 requestId, string reason)",
  "error OnlyOwner()",
  "error InvalidAddress()",
  "error InvalidAmount()",
  "error InvalidPolicy()",
  "error VaultIsFrozen()",
  "error SessionKeyInactive()",
  "error SessionKeyExpired()",
  "error ExceedsMaxPerTx(uint256 requested, uint256 maxAllowed)",
  "error ExceedsDailySpendCap(uint256 requested, uint256 remainingAllowance)",
  "error CounterpartyReputationTooLow(uint8 actualScore, uint8 requiredScore)",
  "error DirectPaymentNotAllowed()",
  "error RequestNotFound(bytes32 requestId)",
  "error RequestNotPending()",
  "error ApprovalRequestExpired()",
] as const;

export const ESCROW_ABI = [
  "function getDeal(bytes32 dealId) view returns (tuple(bytes32 dealId, address buyer, address refundRecipient, address seller, address token, uint256 amount, uint256 protocolFee, uint256 deadline, uint64 submittedAt, uint8 state, string criteriaHash, string deliverableHash, bytes32 verdictHash, uint8 judgeScore))",
  "error DealNotFound()",
  "error InvalidValidatorSignature()",
  "error OracleGracePeriodNotPassed()",
  "error DeadlineNotPassed()",
] as const;

const ERROR_INTERFACE = new ethers.Interface([
  ...VAULT_ABI.filter((line) => line.startsWith("error ")),
  ...ESCROW_ABI.filter((line) => line.startsWith("error ")),
  ...IDENTITY_ABI.filter((line) => line.startsWith("error ")),
  ...REPUTATION_ABI.filter((line) => line.startsWith("error ")),
]);

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Browser-safe deterministic JSON canonicalization identical to @aevum/agent-pay-sdk.
 */
export function canonicalize(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "bigint") return JSON.stringify(value.toString());
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("Non-finite numbers cannot be canonicalized");
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value
      .map((item) => (item === undefined ? "null" : canonicalize(item)))
      .join(",")}]`;
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const ownKeys = Object.keys(obj);
    for (const key of ownKeys) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new Error(`Forbidden prototype key: ${key}`);
      }
    }
    const entries = ownKeys
      .filter((key) => obj[key] !== undefined)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((key) => `${JSON.stringify(key)}:${canonicalize(obj[key])}`);
    return `{${entries.join(",")}}`;
  }
  throw new Error(`Unsupported canonicalization type: ${typeof value}`);
}

export function computeVerdictHashClient(payload: unknown): string {
  return ethers.keccak256(ethers.toUtf8Bytes(canonicalize(payload)));
}

export function sanitizeExternalUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return "#";
  } catch {
    return "#";
  }
}

export function shortAddress(addr: string): string {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

export function shortHash(hash: string): string {
  if (!hash || hash.length < 14) return hash;
  return `${hash.slice(0, 10)}...${hash.slice(-6)}`;
}

export interface ClientDecodedError {
  code: string;
  title: string;
  message: string;
  remediation: string;
}

function fmtUsd(raw: bigint): string {
  return `${ethers.formatUnits(raw, AEVUM_NETWORK.tusd8Decimals)} tUSD8`;
}

export function decodeClientError(err: unknown): ClientDecodedError {
  const rec = (err && typeof err === "object" ? err : {}) as Record<
    string,
    unknown
  >;
  const nestedInfo = rec.info as Record<string, unknown> | undefined;
  const nestedErr = nestedInfo?.error as Record<string, unknown> | undefined;
  const rawData =
    typeof rec.data === "string"
      ? rec.data
      : typeof nestedErr?.data === "string"
        ? nestedErr.data
        : null;

  if (rawData && rawData.startsWith("0x") && rawData.length >= 10) {
    try {
      const parsed = ERROR_INTERFACE.parseError(rawData);
      if (parsed) {
        switch (parsed.name) {
          case "VaultIsFrozen":
            return {
              code: "VAULT_FROZEN",
              title: "Emergency Vault Freeze Active",
              message:
                "All autonomous agent transactions are paused by the owner's emergency circuit-breaker.",
              remediation: "Unfreeze the vault in Vault Controls before resuming.",
            };
          case "SessionKeyInactive":
            return {
              code: "SESSION_KEY_INACTIVE",
              title: "Session Key Inactive or Revoked",
              message:
                "This session key is disabled or was revoked via the instant Kill-Switch.",
              remediation: "Configure a new session key in Vault Controls.",
            };
          case "SessionKeyExpired":
            return {
              code: "SESSION_KEY_EXPIRED",
              title: "Session Key Expired",
              message: "The session key's expiration timestamp has passed.",
              remediation: "Re-issue a session key with a fresh expiry window.",
            };
          case "ExceedsMaxPerTx": {
            const [req, max] = parsed.args as unknown as [bigint, bigint];
            return {
              code: "EXCEEDS_MAX_PER_TX",
              title: "Per-Transaction Limit Exceeded",
              message: `Requested ${fmtUsd(req)} exceeds maxAmountPerTx (${fmtUsd(max)}).`,
              remediation: "Lower the payment amount or increase maxAmountPerTx.",
            };
          }
          case "ExceedsDailySpendCap": {
            const [req, rem] = parsed.args as unknown as [bigint, bigint];
            return {
              code: "EXCEEDS_DAILY_CAP",
              title: "Rolling 24h Spend Cap Exceeded",
              message: `Requested ${fmtUsd(req)} exceeds remaining 24h allowance (${fmtUsd(rem)}).`,
              remediation: "Wait for the 24h rolling window reset or raise daily limit.",
            };
          }
          case "CounterpartyReputationTooLow": {
            const [actual, required] = parsed.args as unknown as [bigint, bigint];
            return {
              code: "REPUTATION_TOO_LOW",
              title: "ERC-8004 Reputation Gate Blocked Seller",
              message: `Seller ERC-8004 score is ${actual}/100, below the required ${required}/100.`,
              remediation: "Choose a higher-reputation seller registered on ERC-8004.",
            };
          }
          case "ApprovalRequestExpired":
            return {
              code: "APPROVAL_EXPIRED",
              title: "Approval Request Expired (24h TTL)",
              message: "The pending human approval request exceeded its 24-hour TTL.",
              remediation: "Have the agent submit a fresh payment request.",
            };
          case "AgentIdentitySoulbound":
            return {
              code: "IDENTITY_SOULBOUND",
              title: "Soulbound Identity Transfer Blocked",
              message:
                "ERC-8004 Agent Identity NFTs are non-transferable to prevent reputation cloning.",
              remediation: "Register a new identity directly from the target address.",
            };
          default:
            return {
              code: parsed.name.toUpperCase(),
              title: `Contract Guardrail: ${parsed.name}`,
              message: `The smart contract reverted with ${parsed.name}.`,
              remediation: "Inspect parameters and contract state.",
            };
        }
      }
    } catch {
      // Fall through to plain message parsing
    }
  }

  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "Unexpected wallet or RPC error";

  if (/user rejected|4001|action_rejected/i.test(rawMsg)) {
    return {
      code: "USER_REJECTED",
      title: "Signature Cancelled",
      message: "You cancelled the transaction in your wallet.",
      remediation: "Confirm the prompt in your wallet when ready.",
    };
  }

  return {
    code: "EXECUTION_ERROR",
    title: "Execution Error",
    message: rawMsg.slice(0, 220),
    remediation: "Verify you are connected to Aevum Testnet (Chain ID 44005).",
  };
}

export async function switchToAevumTestnet(
  provider: Eip1193Provider,
  targetChainId = AEVUM_NETWORK.chainId,
  rpcUrl = AEVUM_NETWORK.rpcUrl,
  explorerUrl = AEVUM_NETWORK.explorerUrl
): Promise<void> {
  const chainIdHex = `0x${targetChainId.toString(16)}`;
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: chainIdHex }],
    });
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (code === 4902) {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: chainIdHex,
            chainName: AEVUM_NETWORK.name,
            rpcUrls: [rpcUrl],
            blockExplorerUrls: [explorerUrl],
            nativeCurrency: {
              name: "Test QDAY",
              symbol: AEVUM_NETWORK.nativeSymbol,
              decimals: AEVUM_NETWORK.nativeDecimals,
            },
          },
        ],
      });
    } else {
      throw err;
    }
  }
}

