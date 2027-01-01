import { createHmac, timingSafeEqual } from "node:crypto";
import type { VaultBillingModel, VaultCategory } from "../../../../shared/subscriptions-vault";
import { fingerprint, sha256 } from "../fingerprint";

export const RECEIPT_PROVIDERS = {
  "google-workspace": { category: "google", billingModel: "seat", title: "Google Workspace" },
  "chatgpt-business": { category: "ai", billingModel: "seat", title: "ChatGPT Business" },
  claude: { category: "ai", billingModel: "api_credit", title: "Claude" },
  supergrok: { category: "ai", billingModel: "seat", title: "SuperGrok" },
  cursor: { category: "plugin", billingModel: "seat", title: "Cursor" },
  copilot: { category: "plugin", billingModel: "seat", title: "Copilot" },
  apple: { category: "mobile", billingModel: "seat", title: "Apple" },
  n8n: { category: "infra", billingModel: "hosting_domain", title: "n8n" },
  sentry: { category: "infra", billingModel: "seat", title: "Sentry" },
} as const;

export type ReceiptProviderId = keyof typeof RECEIPT_PROVIDERS;

export interface ReceiptExtract {
  provider: ReceiptProviderId;
  slug: string;
  title: string;
  category: VaultCategory;
  billingModel: VaultBillingModel;
  renewalAt: string | null;
  costAmountMinor: number;
  currency: string;
  normalizedMonthlySarHalalas: number;
  invoiceId: string;
}

export interface ReceiptIngestResult {
  status: "OK" | "DUPLICATE" | "BLOCKED" | "BLOCKED_MISSING_ENV";
  connected: boolean;
  rawHash: string;
  reason: string | null;
  errorFingerprint: string | null;
  extract: ReceiptExtract | null;
}

export function verifyVaultWebhookSignature(rawBody: string, header: string | undefined, secret: string): boolean {
  if (!secret || !header || !/^sha256=[a-f0-9]{64}$/.test(header)) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const actual = Buffer.from(header.slice(7), "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function parseReceiptExtract(rawBody: string): ReceiptExtract {
  const root = asRecord(JSON.parse(rawBody));
  if (!root) throw new Error("RECEIPT_PAYLOAD_INVALID");
  const providerId = root.provider;
  if (typeof providerId !== "string" || !(providerId in RECEIPT_PROVIDERS)) {
    throw new Error("RECEIPT_PROVIDER_UNKNOWN");
  }
  const known = RECEIPT_PROVIDERS[providerId as ReceiptProviderId];
  const slug = typeof root.slug === "string" ? root.slug.trim() : "";
  const invoiceId = typeof root.invoiceId === "string" ? root.invoiceId.trim() : "";
  const currency = typeof root.currency === "string" ? root.currency.trim().toUpperCase() : "";
  const cost = root.costAmountMinor;
  const monthly = root.normalizedMonthlySarHalalas;
  const renewalAt = typeof root.renewalAt === "string" ? root.renewalAt : null;
  if (!/^[a-z0-9][a-z0-9-]{1,80}$/.test(slug)) throw new Error("RECEIPT_SLUG_INVALID");
  if (!invoiceId || invoiceId.length > 128) throw new Error("RECEIPT_INVOICE_INVALID");
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error("RECEIPT_CURRENCY_INVALID");
  if (typeof cost !== "number" || !Number.isInteger(cost) || cost < 0) throw new Error("RECEIPT_AMOUNT_INVALID");
  if (typeof monthly !== "number" || !Number.isInteger(monthly) || monthly < 0) throw new Error("RECEIPT_MONTHLY_INVALID");
  if (renewalAt && Number.isNaN(Date.parse(renewalAt))) throw new Error("RECEIPT_RENEWAL_INVALID");
  return {
    provider: providerId as ReceiptProviderId,
    slug,
    title: known.title,
    category: known.category,
    billingModel: known.billingModel,
    renewalAt,
    costAmountMinor: cost,
    currency,
    normalizedMonthlySarHalalas: monthly,
    invoiceId,
  };
}

export function inspectReceiptWebhook(rawBody: string, header: string | undefined, secret: string | undefined): ReceiptIngestResult {
  const rawHash = sha256(rawBody);
  if (!secret) {
    const reason = "BLOCKED_MISSING_ENV:HRB_VAULT_WEBHOOK_SECRET";
    return { status: "BLOCKED_MISSING_ENV", connected: false, rawHash, reason, errorFingerprint: fingerprint(reason), extract: null };
  }
  if (!verifyVaultWebhookSignature(rawBody, header, secret)) {
    const reason = "BAD_SIGNATURE";
    return { status: "BLOCKED", connected: false, rawHash, reason, errorFingerprint: fingerprint(reason), extract: null };
  }
  try {
    const extract = parseReceiptExtract(rawBody);
    return { status: "OK", connected: true, rawHash, reason: null, errorFingerprint: null, extract };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "RECEIPT_PAYLOAD_INVALID";
    return { status: "BLOCKED", connected: false, rawHash, reason, errorFingerprint: fingerprint(reason), extract: null };
  }
}
