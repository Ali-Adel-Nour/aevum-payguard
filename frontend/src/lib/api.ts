const BACKEND_BASE =
  process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:3001";

export interface BackendHealth {
  ok: boolean;
  service: string;
  chainId: number;
  rpcUrl: string;
  explorerUrl: string;
  tusd8Address: string;
  contractsConfigured: boolean;
  validatorConfigured: boolean;
  llmEnabled: boolean;
  internalAuthRequired: boolean;
}

export interface FirewallScanResponse {
  safe: boolean;
  promptInjectionDetected: boolean;
  riskScore: number;
  matchedPatterns: string[];
  sanitizedDeliverable: string;
  strippedInvisibleChars: number;
  decodedBase64Blocks: number;
  truncated: boolean;
  detections: Array<{ category: string; weight: number; detail: string }>;
}

export interface CanonicalPayload {
  dealId: string;
  buyer: string;
  seller: string;
  amount: string;
  token: string;
  acceptanceCriteria: string[];
  deliverableHash: string;
  firewallSafe: boolean;
  firewallRiskScore: number;
  approved: boolean;
  score: number;
  verdict: "PASS" | "FAIL";
  reasoning: string;
  modelId: string;
}

export interface AuditRecord {
  dealId: string;
  canonicalPayload: CanonicalPayload;
  verdictHash: string;
  reasoningURI: string;
  firewall: FirewallScanResponse;
  eip712?: {
    validator: string;
    sigDeadline: number;
    signature: string;
  };
  settlementTxHash?: string;
  evaluatedAt: string;
}

export interface AgentReputationProfile {
  agentAddress: string;
  agentId?: string;
  agentURI?: string;
  averageScore: number;
  totalFeedback: number;
  positiveCount: number;
  negativeCount: number;
}

export interface VaultSessionPolicyResponse {
  sessionKey: string;
  maxAmountPerTx: string;
  dailySpendLimit: string;
  humanApprovalThreshold: string;
  spentInCurrentWindow: string;
  windowStart: number;
  expiresAt: number;
  minCounterpartyScore: number;
  restrictToEscrowOnly: boolean;
  active: boolean;
  remainingDailyAllowance: string;
  vaultFrozen: boolean;
}

async function requestJson<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${BACKEND_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Backend request failed (${res.status})`);
  }
  return data;
}

export function fetchHealth(): Promise<BackendHealth> {
  return requestJson<BackendHealth>("/api/health");
}

export function scanPromptFirewall(
  deliverable: string
): Promise<FirewallScanResponse> {
  return requestJson<FirewallScanResponse>("/api/firewall/scan", {
    method: "POST",
    body: JSON.stringify({ deliverable }),
  });
}

export function runJudgeEvaluation(payload: {
  dealId: string;
  buyer: string;
  seller: string;
  token: string;
  amount: string;
  acceptanceCriteria: string[];
  deliverable: string;
  mode?: "auto" | "deterministic";
}): Promise<AuditRecord> {
  return requestJson<AuditRecord>("/api/judge", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchAudits(): Promise<{ audits: AuditRecord[] }> {
  return requestJson<{ audits: AuditRecord[] }>("/api/audits");
}

export function verifyDealAudit(dealId: string): Promise<{
  dealId: string;
  valid: boolean;
  computedHash: string;
  expectedHash: string;
  record: AuditRecord;
}> {
  return requestJson(`/api/verify/${encodeURIComponent(dealId)}`);
}

export function fetchAgentReputation(
  address: string
): Promise<AgentReputationProfile> {
  return requestJson(`/api/reputation/${encodeURIComponent(address)}`);
}

export function fetchVaultSession(
  sessionKey: string
): Promise<VaultSessionPolicyResponse> {
  return requestJson(`/api/vault/${encodeURIComponent(sessionKey)}`);
}

export function decodeRevertViaBackend(errorPayload: {
  data: string;
}): Promise<{
  code: string;
  title: string;
  message: string;
  remediation: string;
}> {
  return requestJson("/api/decode-error", {
    method: "POST",
    body: JSON.stringify({ error: errorPayload }),
  });
}

