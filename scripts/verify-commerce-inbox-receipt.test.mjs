import assert from "node:assert/strict";
import test from "node:test";
import { validateCommerceInboxReceipt } from "./verify-commerce-inbox-receipt.mjs";

const SHA = "1".repeat(40);
const HASH = "2".repeat(64);
const valid = () => ({
  schemaVersion: 1,
  receiptType: "CI_POSTGRESQL_COMMERCE_ORDER_INBOX",
  candidateSha: SHA,
  database: "hrb_test",
  syntheticOnly: true,
  productionDataTouched: false,
  providerApiContacted: false,
  accountingPostings: 0,
  inventoryMovements: 0,
  paymentAttempts: 0,
  liveWebhookAccepted: false,
  tenantFixture: "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS",
  testSuite: "server/commerce-order-inbox.postgres.integration.test.ts",
  testSuiteSha256: HASH,
  serviceSha256: HASH,
  routerSha256: HASH,
  migrationSha256: HASH,
  manifest: [
    ".github/workflows/hrb-canonical-ci.yml",
    "drizzle/0077_commerce_order_inbox.sql",
    "server/commerceOrderInbox.ts",
    "server/routers/commerceOrders.ts",
    "server/commerce-order-inbox.postgres.integration.test.ts",
    "scripts/verify-commerce-inbox-receipt.mjs",
    "scripts/verify-commerce-inbox-receipt.test.mjs",
    "scripts/verify-commerce-actor-race.test.mjs",
    "server/routers.ts",
  ],
  gates: {
    positiveTenantAInsert: "PASS",
    positiveTenantBInsert: "PASS",
    connectionScopedIdentity: "PASS",
    inactiveActorReplayRejected: "PASS",
    exactReplayDeduplicated: "PASS",
    conflictingReplayRejected: "PASS",
    crossTenantReadIsolation: "PASS",
    reviewOnlyStates: "PASS",
    zeroProviderTraffic: "PASS",
    zeroFinancialInventoryPaymentEffects: "PASS",
  },
  observedAt: new Date().toISOString(),
});

test("accepts exact-SHA synthetic commerce inbox evidence", () => {
  assert.equal(validateCommerceInboxReceipt(valid(), SHA).candidateSha, SHA);
});

test("rejects another candidate SHA", () => {
  assert.throws(() => validateCommerceInboxReceipt(valid(), "3".repeat(40)), /does not match/);
});

test("rejects production or provider side effects", () => {
  const receipt = valid();
  receipt.productionDataTouched = true;
  receipt.providerApiContacted = true;
  receipt.liveWebhookAccepted = true;
  assert.throws(() => validateCommerceInboxReceipt(receipt, SHA), /productionDataTouched.*providerApiContacted.*liveWebhookAccepted/);
});

test("rejects accounting, inventory or payment side effects", () => {
  const receipt = valid();
  receipt.accountingPostings = 1;
  receipt.inventoryMovements = 1;
  receipt.paymentAttempts = 1;
  assert.throws(() => validateCommerceInboxReceipt(receipt, SHA), /accountingPostings.*inventoryMovements.*paymentAttempts/);
});

test("rejects an altered manifest, digest or gate", () => {
  const receipt = valid();
  receipt.manifest = receipt.manifest.slice(1);
  receipt.routerSha256 = "bad";
  receipt.gates.crossTenantReadIsolation = "FAIL";
  assert.throws(() => validateCommerceInboxReceipt(receipt, SHA), /routerSha256.*manifest.*crossTenantReadIsolation/);
});

test("rejects a receipt that omits the inactive-actor replay gate", () => {
  const receipt = valid();
  delete receipt.gates.inactiveActorReplayRejected;
  assert.throws(
    () => validateCommerceInboxReceipt(receipt, SHA),
    /inactiveActorReplayRejected/,
  );
});

