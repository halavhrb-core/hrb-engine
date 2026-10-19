import assert from "node:assert/strict";
import test from "node:test";
import { validateSocialLifecycleReceipt } from "./verify-social-lifecycle-receipt.mjs";

const SHA = "1".repeat(40);
const HASH = "2".repeat(64);
const valid = () => ({
  schemaVersion: 1,
  receiptType: "CI_POSTGRESQL_SOCIAL_LIFECYCLE",
  candidateSha: SHA,
  database: "hrb_test",
  syntheticOnly: true,
  productionDataTouched: false,
  providerApiContacted: false,
  outboundMessagesOrPosts: 0,
  tenantFixture: "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS",
  testSuite: "server/social-adapter-lifecycle.postgres.integration.test.ts",
  testSuiteSha256: HASH,
  routerSha256: HASH,
  manifest: [
    "server/routers/integrations.ts",
    "server/social-adapter-lifecycle.postgres.integration.test.ts",
    "scripts/verify-social-lifecycle-receipt.mjs",
    "scripts/verify-social-lifecycle-receipt.test.mjs",
  ],
  gates: {
    positiveTenantAHandoff: "PASS",
    positiveTenantBHandoff: "PASS",
    verifiedConnectionNotDowngraded: "PASS",
    localDisconnectClearsCredential: "PASS",
    setupMetadataPreserved: "PASS",
    reconnectDurablyRearmed: "PASS",
    crossTenantIsolation: "PASS",
    providerRevocationNotClaimed: "PASS",
    zeroOutboundTraffic: "PASS",
  },
  observedAt: new Date().toISOString(),
});

test("accepts exact-SHA synthetic social lifecycle evidence", () => {
  assert.equal(validateSocialLifecycleReceipt(valid(), SHA).candidateSha, SHA);
});

test("rejects another candidate SHA", () => {
  assert.throws(() => validateSocialLifecycleReceipt(valid(), "3".repeat(40)), /does not match/);
});

test("rejects a missing reconnect, isolation or disconnect gate", () => {
  for (const gate of ["reconnectDurablyRearmed", "crossTenantIsolation", "localDisconnectClearsCredential"]) {
    const receipt = valid();
    delete receipt.gates[gate];
    assert.throws(() => validateSocialLifecycleReceipt(receipt, SHA), new RegExp(gate));
  }
});

test("rejects production, provider or outbound traffic claims", () => {
  for (const mutate of [
    r => { r.productionDataTouched = true; },
    r => { r.providerApiContacted = true; },
    r => { r.outboundMessagesOrPosts = 1; },
  ]) {
    const receipt = valid();
    mutate(receipt);
    assert.throws(() => validateSocialLifecycleReceipt(receipt, SHA));
  }
});

test("rejects altered manifest and digests", () => {
  const changed = valid();
  changed.manifest = changed.manifest.slice(0, 3);
  assert.throws(() => validateSocialLifecycleReceipt(changed, SHA), /manifest/);
  const badDigest = valid();
  badDigest.routerSha256 = "bad";
  assert.throws(() => validateSocialLifecycleReceipt(badDigest, SHA), /routerSha256/);
});
