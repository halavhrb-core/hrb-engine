/** Contract shared by the vault service and the owner screen. No sample rows. */

export const VAULT_CATEGORIES = ["google", "ai", "plugin", "infra", "mobile"] as const;
export const VAULT_BILLING_MODELS = ["seat", "api_credit", "hosting_domain", "trial"] as const;
export const VAULT_ITEM_STATUSES = ["active", "expiring_soon", "expired", "payment_declined", "trial"] as const;
export const VAULT_SOURCE_TYPES = ["api", "receipt_email", "manual_verified"] as const;
export const VAULT_SPEND_ACTIONS = ["renew", "subscribe", "topup", "upgrade"] as const;
export const VAULT_SPEND_STATUSES = ["QUOTED", "APPROVED_ONCE", "EXECUTED", "BLOCKED", "EXPIRED"] as const;

export const VAULT_TABS = [
  { id: "all", label: "الكل" },
  { id: "google", label: "Google" },
  { id: "ai", label: "الذكاء الاصطناعي" },
  { id: "plugin", label: "الإضافات والأدوات" },
  { id: "infra", label: "النطاقات والخوادم" },
] as const;

export type VaultTabId = (typeof VAULT_TABS)[number]["id"];
export type VaultCategory = (typeof VAULT_CATEGORIES)[number];
export type VaultBillingModel = (typeof VAULT_BILLING_MODELS)[number];
export type VaultItemStatus = (typeof VAULT_ITEM_STATUSES)[number];
export type VaultSourceType = (typeof VAULT_SOURCE_TYPES)[number];
export type VaultSpendAction = (typeof VAULT_SPEND_ACTIONS)[number];

export const SNAPSHOT_BUDGET_MS = 150;
export const REFRESH_CUTOFF_MS = 4500;
export const TLS_TIMEOUT_MS = 4000;
export const SPEND_TOKEN_TTL_SECONDS = 300;

export function categoryInTab(category: string, tab: VaultTabId): boolean {
  if (tab === "all") return true;
  if (tab === "plugin") return category === "plugin" || category === "mobile";
  return category === tab;
}

export function formatSarFromHalalas(halalas: number): string {
  const amount = (halalas / 100).toFixed(2);
  return `${amount} ر.س`;
}

export interface VaultReceiptView {
  id: string;
  traceId: string;
  connectorName: string;
  httpStatus: number | null;
  latencyMs: number;
  rawHash: string;
  errorFingerprint: string | null;
  checkedAt: string;
  checkStatus: string;
}

export interface VaultItemView {
  id: string;
  slug: string;
  provider: string;
  title: string;
  category: VaultCategory;
  billingModel: VaultBillingModel;
  status: VaultItemStatus;
  costAmountMinor: number;
  currency: string;
  normalizedMonthlySarHalalas: number;
  walletBalanceMinor: number;
  autoRenew: boolean;
  renewalAt: string | null;
  targetDomainOrAccount: string | null;
  sslStatus: string | null;
  sourceType: VaultSourceType;
  lastSyncedAt: string | null;
  lastReceipt: VaultReceiptView | null;
}

export interface VaultCounters {
  monthlyCommitmentHalalas: number;
  monthlyCommitmentSar: string;
  expiringWithin7Days: number;
  walletBalanceHalalas: number;
  alertCount: number;
}

export interface VaultCheckView {
  connectorName: string;
  status: "OK" | "BLOCKED" | "BLOCKED_MISSING_ENV" | "TIMEOUT_FALLBACK" | "HOSTNAME_MISMATCH" | "DUPLICATE";
  latencyMs: number;
  cutoffMs: number;
  errorFingerprint: string | null;
  reason: string | null;
  httpStatus: number | null;
  connected: boolean;
  itemId: string | null;
}

export interface VaultPayload {
  generatedAt: string;
  counters: VaultCounters;
  items: VaultItemView[];
  checks: VaultCheckView[];
  cache: { source: "memory" | "database" | "stale"; ageMs: number };
  readBudgetMs: number;
  refreshCutoffMs: number;
}
