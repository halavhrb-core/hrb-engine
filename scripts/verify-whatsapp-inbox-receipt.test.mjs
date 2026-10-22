import assert from "node:assert/strict";
import test from "node:test";

import { validateWhatsAppInboxReceipt } from "./verify-whatsapp-inbox-receipt.mjs";

const sha = "a".repeat(40);
const manifest = [
  "drizzle/0078_whatsapp_account_identity.sql",
  "scripts/assert-latest-canonical-schema.sh",
  "server/integrations/whatsappStore.ts",
  "server/integrations/whatsappStore.postgres.integration.test.ts",
  "scripts/verify-whatsapp-account-identity.test.mjs",
  "scripts/verify-whatsapp-inbox-receipt.mjs",
  "scripts/verify-whatsapp-inbox-receipt.test.mjs",
];
const base = {
  schemaVersion: 1,
  receiptType: "CI_POSTGRESQL_WHATSAPP_INBOX",
  candidateSha: sha,
  database: "hrb_test",
  syntheticOnly: true,
  productionDataTouched: false,
  metaApiContacted: false,
  outboundMessages: 0,
  tenantFixture: "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS",
  testSuite: "server/integrations/whatsappStore.postgres.integration.test.ts",
  testSuiteSha256: "b".repeat(64),
  storeSha256: "c".repeat(64),
  migrationSha256: "d".repeat(64),
  schemaGateSha256: "e".repeat(64),
  manifest,
  gates: {
    activePhoneAndWabaAccepted: "PASS",
    wrongWabaRejected: "PASS",
    databaseAccountIdentityBound: "PASS",
    payloadDigestConstrained: "PASS",
    positiveTenantAInbox: "PASS",
    positiveTenantBInbox: "PASS",
    crossTenantReadIsolation: "PASS",
    exactReplayDeduplicated: "PASS",
    conflictingReplayRejected: "PASS",
    contentEncryptedAtRest: "PASS",
    decryptedInboxExact: "PASS",
  },
  observedAt: new Date().toISOString(),
};

test("accepts exact-SHA synthetic PostgreSQL WhatsApp evidence", () => {
  assert.equal(validateWhatsAppInboxReceipt(structuredClone(base), sha).candidateSha, sha);
});
test("rejects another candidate SHA", () => {
  assert.throws(
    () => validateWhatsAppInboxReceipt(structuredClone(base), "d".repeat(40)),
    /candidateSha does not match/,
  );
});
test("rejects missing WABA, tenant or conflict gates", () => {
  const receipt = structuredClone(base);
  receipt.gates.wrongWabaRejected = "FAIL";
  receipt.gates.databaseAccountIdentityBound = undefined;
  receipt.gates.payloadDigestConstrained = "FAIL";
  receipt.gates.crossTenantReadIsolation = undefined;
  receipt.gates.conflictingReplayRejected = "FAIL";
  assert.throws(
    () => validateWhatsAppInboxReceipt(receipt, sha),
    /wrongWabaRejected.*databaseAccountIdentityBound.*payloadDigestConstrained.*crossTenantReadIsolation.*conflictingReplayRejected/,
  );
});

test("rejects production, Meta contact or outbound traffic", () => {
  const receipt = structuredClone(base);
  receipt.database = "hrb_production";
  receipt.productionDataTouched = true;
  receipt.metaApiContacted = true;
  receipt.outboundMessages = 1;
  assert.throws(
    () => validateWhatsAppInboxReceipt(receipt, sha),
    /database.*productionDataTouched.*metaApiContacted.*outboundMessages/,
  );
});

test("rejects an altered manifest or unbound file digests", () => {
  const receipt = structuredClone(base);
  receipt.manifest = [...manifest, "unreviewed.ts"];
  receipt.testSuiteSha256 = "bad";
  receipt.storeSha256 = "";
  receipt.migrationSha256 = "bad";
  receipt.schemaGateSha256 = "";
  assert.throws(
    () => validateWhatsAppInboxReceipt(receipt, sha),
    /testSuiteSha256.*storeSha256.*migrationSha256.*schemaGateSha256.*manifest/,
  );
});
