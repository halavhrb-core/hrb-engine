import { describe, expect, it } from "vitest";
import {
  buildCommerceOrderReviewPlan,
  commerceOrderFingerprint,
  decideCommerceInboxEvent,
  syntheticCommerceOrderSchema,
  type SyntheticCommerceOrder,
} from "./commerce-order-contract";

function order(eventId = "evt-1", orderId = "order-1", unitPrice = 25): SyntheticCommerceOrder {
  return {
    synthetic: true,
    connectionId: 7,
    provider: "SALLA",
    contractVersion: "commerce.order.v1",
    externalEventId: eventId,
    externalOrderId: orderId,
    occurredAt: "2026-10-17T09:00:00.000Z",
    currency: "SAR",
    branchRef: "BRANCH-SYNTHETIC",
    lines: [
      { sku: "SKU-B", quantity: 1, unitPrice },
      { sku: "SKU-A", quantity: 2, unitPrice: 10 },
    ],
  };
}

describe("commerce order v1 review contract", () => {
  it("accepts a bounded synthetic order and computes the gross total", () => {
    const plan = buildCommerceOrderReviewPlan(order());
    expect(plan.grossTotal).toBe(45);
    expect(plan.state).toBe("PENDING_REVIEW");
  });

  it("rejects duplicate SKU lines before staging", () => {
    const input = order();
    input.lines[1].sku = input.lines[0].sku;
    expect(syntheticCommerceOrderSchema.safeParse(input).success).toBe(false);
  });

  it("keeps a stable fingerprint when line order changes", () => {
    const a = order();
    const b = { ...a, lines: [...a.lines].reverse() };
    expect(commerceOrderFingerprint(a)).toBe(commerceOrderFingerprint(b));
  });

  it("deduplicates an identical event and conflicts on payload reuse", () => {
    const input = order();
    const fingerprint = commerceOrderFingerprint(input);
    expect(decideCommerceInboxEvent(fingerprint, input)).toBe("DEDUPLICATE");
    expect(decideCommerceInboxEvent(fingerprint, order("evt-1", "order-1", 26))).toBe("CONFLICT");
  });

  it("keeps inventory, accounting and payment effects fail-closed", () => {
    expect(buildCommerceOrderReviewPlan(order())).toMatchObject({
      inventoryState: "PENDING_REVIEW",
      accountingState: "PENDING_REVIEW",
      paymentState: "NOT_REQUESTED",
      providerIdentityState: "AUTH_VERIFIED_SYNC_UNTESTED",
      providerSyncVerified: false,
      liveWebhookAccepted: false,
    });
  });

  it("builds two concurrent order plans without collapsing their identities", async () => {
    const plans = await Promise.all([
      Promise.resolve(buildCommerceOrderReviewPlan(order("evt-a", "order-a"))),
      Promise.resolve(buildCommerceOrderReviewPlan(order("evt-b", "order-b"))),
    ]);
    expect(new Set(plans.map(plan => plan.externalOrderId)).size).toBe(2);
  });
});
