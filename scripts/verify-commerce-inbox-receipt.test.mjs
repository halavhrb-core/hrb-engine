import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
  calculateCommerceInboxManifest,
  validateCommerceInboxReceipt,
  verifyCommerceInboxManifest,
} from "./verify-commerce-inbox-receipt.mjs";

const SHA = "1".repeat(40);
const HASH = "2".repeat(64);
const RUN_ID = "123456789";
const valid = () => ({
  schemaVersion: 1,
  receiptType: "CI_POSTGRESQL_COMMERCE_ORDER_INBOX",
  candidateSha: SHA,
  runId: RUN_ID,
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
  manifestSha256: HASH,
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
    ordinaryMemberReplayRejected: "PASS",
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
  assert.equal(validateCommerceInboxReceipt(valid(), SHA, RUN_ID).candidateSha, SHA);
});

test("rejects a receipt from another CI run", () => {
  assert.throws(
    () => validateCommerceInboxReceipt(valid(), SHA, "987654321"),
    /runId does not match the current CI run/,
  );
});

test("rejects malformed or missing CI run ids", () => {
  for (const runId of [undefined, "", "0", "-1", "run-123", "1".repeat(21)]) {
    const receipt = valid();
    receipt.runId = runId;
    assert.throws(
      () => validateCommerceInboxReceipt(receipt, SHA),
      /runId must be a positive decimal CI run id/,
    );
  }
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

test("rejects a receipt that omits the ordinary-member replay gate", () => {
  const receipt = valid();
  delete receipt.gates.ordinaryMemberReplayRejected;
  assert.throws(
    () => validateCommerceInboxReceipt(receipt, SHA),
    /ordinaryMemberReplayRejected/,
  );
});

test("binds every receipt digest to the reviewed working-tree bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "hrb-commerce-receipt-"));
  const receipt = valid();
  for (const [index, path] of receipt.manifest.entries()) {
    const absolute = join(root, path);
    await mkdir(dirname(absolute), { recursive: true });
    await writeFile(absolute, `reviewed-${index}\n`, "utf8");
  }

  const calculated = await calculateCommerceInboxManifest(root);
  receipt.manifestSha256 = calculated.manifestSha256;
  receipt.testSuiteSha256 = calculated.fileSha256[receipt.testSuite];
  receipt.serviceSha256 = calculated.fileSha256["server/commerceOrderInbox.ts"];
  receipt.routerSha256 = calculated.fileSha256["server/routers/commerceOrders.ts"];
  receipt.migrationSha256 = calculated.fileSha256["drizzle/0077_commerce_order_inbox.sql"];
  await assert.doesNotReject(() => verifyCommerceInboxManifest(receipt, root));

  await writeFile(
    join(root, "server/commerceOrderInbox.ts"),
    "tampered-after-receipt\n",
    "utf8",
  );
  await assert.rejects(
    () => verifyCommerceInboxManifest(receipt, root),
    /manifestSha256.*serviceSha256/,
  );
});


