import { z } from "zod";

export const commerceOrderLineSchema = z.object({
  sku: z.string().trim().min(1).max(96),
  quantity: z.number().positive().max(1_000_000),
  unitPrice: z.number().nonnegative().max(1_000_000),
}).strict();

export const syntheticCommerceOrderSchema = z.object({
  synthetic: z.literal(true),
  connectionId: z.number().int().positive(),
  provider: z.literal("SALLA"),
  contractVersion: z.literal("commerce.order.v1"),
  externalEventId: z.string().trim().min(1).max(190),
  externalOrderId: z.string().trim().min(1).max(128),
  occurredAt: z.string().datetime({ offset: true }),
  currency: z.string().trim().regex(/^[A-Z]{3}$/),
  branchRef: z.string().trim().min(1).max(96),
  lines: z.array(commerceOrderLineSchema).min(1).max(200),
}).strict().superRefine((value, ctx) => {
  const skus = value.lines.map(line => line.sku);
  if (new Set(skus).size !== skus.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["lines"], message: "ORDER_DUPLICATE_SKU" });
  }
});

export type SyntheticCommerceOrder = z.infer<typeof syntheticCommerceOrderSchema>;

export function canonicalCommerceOrder(value: SyntheticCommerceOrder) {
  return {
    provider: value.provider,
    contractVersion: value.contractVersion,
    externalEventId: value.externalEventId,
    externalOrderId: value.externalOrderId,
    occurredAt: new Date(value.occurredAt).toISOString(),
    currency: value.currency,
    branchRef: value.branchRef,
    lines: [...value.lines]
      .sort((a, b) => a.sku.localeCompare(b.sku))
      .map(line => ({ sku: line.sku, quantity: line.quantity, unitPrice: line.unitPrice })),
  };
}

export function commerceOrderGrossTotal(value: SyntheticCommerceOrder) {
  return value.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
}

export type CommerceInboxDecision = "INSERT" | "DEDUPLICATE" | "CONFLICT";

export function commerceOrderFingerprint(value: SyntheticCommerceOrder) {
  return JSON.stringify(canonicalCommerceOrder(value));
}

export function decideCommerceInboxEvent(
  existingFingerprint: string | null,
  value: SyntheticCommerceOrder,
): CommerceInboxDecision {
  if (existingFingerprint === null) return "INSERT";
  return existingFingerprint === commerceOrderFingerprint(value) ? "DEDUPLICATE" : "CONFLICT";
}

export function buildCommerceOrderReviewPlan(value: SyntheticCommerceOrder) {
  const parsed = syntheticCommerceOrderSchema.parse(value);
  return {
    externalEventId: parsed.externalEventId,
    externalOrderId: parsed.externalOrderId,
    grossTotal: commerceOrderGrossTotal(parsed),
    fingerprint: commerceOrderFingerprint(parsed),
    state: "PENDING_REVIEW" as const,
    inventoryState: "PENDING_REVIEW" as const,
    accountingState: "PENDING_REVIEW" as const,
    paymentState: "NOT_REQUESTED" as const,
    providerIdentityState: "AUTH_VERIFIED_SYNC_UNTESTED" as const,
    providerSyncVerified: false as const,
    liveWebhookAccepted: false as const,
  };
}
