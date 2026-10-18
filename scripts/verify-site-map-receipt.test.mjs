import assert from "node:assert/strict";
import test from "node:test";

import { validateSiteMapReceipt } from "./verify-site-map-receipt.mjs";

const sha = "a".repeat(40);
const base = {
  schemaVersion: 1,
  receiptType: "CI_POSTGRESQL_TENANT_SITE_MAP",
  candidateSha: sha,
  database: "hrb_test",
  testSuite: "server/site-map.postgres.integration.test.ts",
  testSuiteSha256: "b".repeat(64),
  syntheticOnly: true,
  productionDataTouched: false,
  tenantFixture: "TWO_DISTINCT_RUNTIME_GENERATED_TENANTS",
  googleMapsUsed: false,
  engineeringScaleClaimed: false,
  gates: {
    legalAdmission: "PASS",
    latestSessionSelected: "PASS",
    olderSessionExcluded: "PASS",
    measuredStatePreserved: "PASS",
    unmeasuredStatePreserved: "PASS",
    accessEvidenceProjected: "PASS",
    blindSpotProjected: "PASS",
    registeredDeviceProjected: "PASS",
    reopenExact: "PASS",
    crossTenantProjectionIsolated: "PASS",
  },
  observedAt: "2026-10-18T09:30:00.000Z",
};

test("accepts an exact-SHA synthetic PostgreSQL site-map receipt", () => {
  assert.equal(validateSiteMapReceipt(structuredClone(base), sha).candidateSha, sha);
});

test("rejects another candidate SHA", () => {
  assert.throws(
    () => validateSiteMapReceipt(structuredClone(base), "c".repeat(40)),
    /candidateSha does not match/,
  );
});

test("rejects missing latest-session or tenant-isolation proof", () => {
  const receipt = structuredClone(base);
  receipt.gates.latestSessionSelected = "FAIL";
  receipt.gates.crossTenantProjectionIsolated = undefined;
  assert.throws(
    () => validateSiteMapReceipt(receipt, sha),
    /latestSessionSelected.*crossTenantProjectionIsolated|crossTenantProjectionIsolated.*latestSessionSelected/,
  );
});

test("rejects production contact or a non-disposable database", () => {
  const receipt = structuredClone(base);
  receipt.productionDataTouched = true;
  receipt.database = "hrb_production";
  assert.throws(
    () => validateSiteMapReceipt(receipt, sha),
    /productionDataTouched.*database|database.*productionDataTouched/,
  );
});

test("rejects Google Maps, engineering-scale claims or an unbound suite digest", () => {
  const receipt = structuredClone(base);
  receipt.googleMapsUsed = true;
  receipt.engineeringScaleClaimed = true;
  receipt.testSuiteSha256 = "not-a-hash";
  assert.throws(
    () => validateSiteMapReceipt(receipt, sha),
    /googleMapsUsed.*engineeringScaleClaimed.*testSuiteSha256|testSuiteSha256.*googleMapsUsed/,
  );
});
