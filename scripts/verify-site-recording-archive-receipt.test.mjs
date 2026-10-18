import assert from "node:assert/strict";
import test from "node:test";

import { validateSiteRecordingArchiveReceipt } from "./verify-site-recording-archive-receipt.mjs";

const sha = "a".repeat(40);
const base = {
  schemaVersion: 1,
  receiptType: "CI_POSTGRESQL_SITE_RECORDING_ARCHIVE",
  candidateSha: sha,
  database: "hrb_test",
  testSuite: "server/site-recording-archive.postgres.integration.test.ts",
  testSuiteSha256: "b".repeat(64),
  syntheticOnly: true,
  productionDataTouched: false,
  tenantFixture: "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS",
  physicalCameraContacted: false,
  objectStorageContacted: false,
  secretsPersisted: false,
  gates: {
    legalAdmission: "PASS",
    positiveTenantAArchive: "PASS",
    positiveTenantBArchive: "PASS",
    expiredPlaybackHidden: "PASS",
    crossTenantLinkRejected: "PASS",
    crossTenantStorageKeyRejected: "PASS",
    mediaBoundsEnforced: "PASS",
    retentionBoundsEnforced: "PASS",
    lifecycleConstraintsEnforced: "PASS",
    freshCallerReopenExact: "PASS",
  },
  observedAt: "2026-10-18T16:20:00.000Z",
};

test("accepts an exact-SHA synthetic PostgreSQL recording archive receipt", () => {
  assert.equal(
    validateSiteRecordingArchiveReceipt(structuredClone(base), sha).candidateSha,
    sha,
  );
});

test("rejects another candidate SHA", () => {
  assert.throws(
    () => validateSiteRecordingArchiveReceipt(structuredClone(base), "c".repeat(40)),
    /candidateSha does not match/,
  );
});

test("rejects incomplete tenant and retention proof", () => {
  const receipt = structuredClone(base);
  receipt.gates.positiveTenantBArchive = undefined;
  receipt.gates.expiredPlaybackHidden = "FAIL";
  assert.throws(
    () => validateSiteRecordingArchiveReceipt(receipt, sha),
    /positiveTenantBArchive.*expiredPlaybackHidden|expiredPlaybackHidden.*positiveTenantBArchive/,
  );
});

test("rejects production, physical camera or object-storage contact", () => {
  const receipt = structuredClone(base);
  receipt.productionDataTouched = true;
  receipt.physicalCameraContacted = true;
  receipt.objectStorageContacted = true;
  receipt.database = "hrb_production";
  assert.throws(
    () => validateSiteRecordingArchiveReceipt(receipt, sha),
    /database|productionDataTouched|physicalCameraContacted|objectStorageContacted/,
  );
});

test("rejects secret persistence or an unbound suite digest", () => {
  const receipt = structuredClone(base);
  receipt.secretsPersisted = true;
  receipt.testSuiteSha256 = "not-a-hash";
  assert.throws(
    () => validateSiteRecordingArchiveReceipt(receipt, sha),
    /testSuiteSha256.*secretsPersisted|secretsPersisted.*testSuiteSha256/,
  );
});
