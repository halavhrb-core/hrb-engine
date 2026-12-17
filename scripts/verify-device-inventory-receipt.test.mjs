import assert from "node:assert/strict";
import test from "node:test";

import { validateDeviceInventoryReceipt } from "./verify-device-inventory-receipt.mjs";

const sha = "a".repeat(40);
const base = {
  schemaVersion: 1,
  receiptType: "CI_POSTGRESQL_TENANT_DEVICE_INVENTORY",
  candidateSha: sha,
  database: "hrb_test",
  testSuite: "server/device-inventory.postgres.integration.test.ts",
  testSuiteSha256: "b".repeat(64),
  syntheticOnly: true,
  productionDataTouched: false,
  tenantFixture: "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS",
  physicalProbePerformed: false,
  liveDeviceContacted: false,
  secretsPersisted: false,
  gates: {
    legalAdmission: "PASS",
    positiveTenantAInventory: "PASS",
    positiveTenantBInventory: "PASS",
    sameTenantZoneAccepted: "PASS",
    crossSiteZoneRejected: "PASS",
    crossTenantZoneRejected: "PASS",
    declaredProtocolUnverified: "PASS",
    capabilitiesNormalized: "PASS",
    verificationConstraintsEnforced: "PASS",
    endpointCredentialColumnsAbsent: "PASS",
    freshCallerReopenExact: "PASS",
  },
  observedAt: "2026-10-18T14:30:00.000Z",
};

test("accepts an exact-SHA synthetic PostgreSQL device-inventory receipt", () => {
  assert.equal(
    validateDeviceInventoryReceipt(structuredClone(base), sha).candidateSha,
    sha,
  );
});

test("rejects another candidate SHA", () => {
  assert.throws(
    () =>
      validateDeviceInventoryReceipt(
        structuredClone(base),
        "c".repeat(40),
      ),
    /candidateSha does not match/,
  );
});

test("rejects empty or incomplete tenant-boundary proof", () => {
  const receipt = structuredClone(base);
  receipt.gates.positiveTenantBInventory = undefined;
  receipt.gates.crossTenantZoneRejected = "FAIL";
  assert.throws(
    () => validateDeviceInventoryReceipt(receipt, sha),
    /positiveTenantBInventory.*crossTenantZoneRejected|crossTenantZoneRejected.*positiveTenantBInventory/,
  );
});

test("rejects production contact, live probing or a non-disposable database", () => {
  const receipt = structuredClone(base);
  receipt.productionDataTouched = true;
  receipt.liveDeviceContacted = true;
  receipt.physicalProbePerformed = true;
  receipt.database = "hrb_production";
  assert.throws(
    () => validateDeviceInventoryReceipt(receipt, sha),
    /database|productionDataTouched|liveDeviceContacted|physicalProbePerformed/,
  );
});

test("rejects secret persistence or an unbound suite digest", () => {
  const receipt = structuredClone(base);
  receipt.secretsPersisted = true;
  receipt.testSuiteSha256 = "not-a-hash";
  assert.throws(
    () => validateDeviceInventoryReceipt(receipt, sha),
    /testSuiteSha256.*secretsPersisted|secretsPersisted.*testSuiteSha256/,
  );
});
