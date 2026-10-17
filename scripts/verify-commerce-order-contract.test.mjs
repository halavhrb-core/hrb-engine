import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync("shared/commerce-order-contract.ts", "utf8");
const tests = readFileSync("shared/commerce-order-contract.test.ts", "utf8");

test("contract is explicitly synthetic, Salla-only and versioned", () => {
  assert.match(source, /synthetic: z\.literal\(true\)/);
  assert.match(source, /provider: z\.literal\("SALLA"\)/);
  assert.match(source, /contractVersion: z\.literal\("commerce\.order\.v1"\)/);
});

test("contract rejects duplicate SKU lines", () => {
  assert.match(source, /new Set\(skus\)\.size !== skus\.length/);
  assert.match(source, /ORDER_DUPLICATE_SKU/);
});

test("fingerprint canonicalizes line ordering", () => {
  assert.match(source, /sort\(\(a, b\) => a\.sku\.localeCompare\(b\.sku\)\)/);
  assert.match(tests, /keeps a stable fingerprint when line order changes/);
});

test("inbox decision distinguishes insert, duplicate and conflict", () => {
  assert.match(source, /CommerceInboxDecision = "INSERT" \| "DEDUPLICATE" \| "CONFLICT"/);
  assert.match(source, /existingFingerprint === null\) return "INSERT"/);
  assert.match(source, /\? "DEDUPLICATE" : "CONFLICT"/);
});

test("inventory and accounting stay pending review", () => {
  assert.match(source, /inventoryState: "PENDING_REVIEW"/);
  assert.match(source, /accountingState: "PENDING_REVIEW"/);
});

test("payment and provider side effects remain disabled", () => {
  assert.match(source, /paymentState: "NOT_REQUESTED"/);
  assert.match(source, /providerSyncVerified: false/);
  assert.match(source, /liveWebhookAccepted: false/);
});

test("provider identity never becomes a synchronization claim", () => {
  assert.match(source, /providerIdentityState: "AUTH_VERIFIED_SYNC_UNTESTED"/);
});

test("unit suite covers duplicate event payload conflict", () => {
  assert.match(tests, /deduplicates an identical event and conflicts on payload reuse/);
  assert.match(tests, /COMMERCE_EVENT_REUSED_WITH_DIFFERENT_PAYLOAD|toBe\("CONFLICT"\)/);
});

test("unit suite covers two concurrent distinct orders", () => {
  assert.match(tests, /builds two concurrent order plans without collapsing their identities/);
  assert.match(tests, /Promise\.all/);
});

test("order input excludes customer and payment fields", () => {
  const schemaBlock = source.slice(source.indexOf("syntheticCommerceOrderSchema"), source.indexOf("export type SyntheticCommerceOrder"));
  assert.doesNotMatch(schemaBlock, /customer|email|phone|card|payment/i);
});
