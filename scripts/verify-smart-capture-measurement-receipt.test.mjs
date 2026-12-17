import assert from "node:assert/strict";
import test from "node:test";

import { validateMeasurementReceipt } from "./verify-smart-capture-measurement-receipt.mjs";

const sha = "a".repeat(40);
const suiteHash = "b".repeat(64);
const base = {
  schemaVersion: 1,
  receiptType: "CI_POSTGRESQL_SMART_CAPTURE_MEASUREMENT",
  candidateSha: sha,
  database: "hrb_test",
  testSuite: "server/smart-capture-measurement.postgres.integration.test.ts",
  testSuiteSha256: suiteHash,
  syntheticOnly: true,
  productionDataTouched: false,
  tenantFixture: "TWO_DISTINCT_RUNTIME_GENERATED_TENANTS",
  measurementUnit: "m",
  tolerancePercent: 5,
  gates: {
    legalAdmission: "PASS",
    calibratedArSave: "PASS",
    persistedReference: "PASS",
    persistedError: "PASS",
    dimensionReceiptBound: "PASS",
    reopenExact: "PASS",
    highErrorRejected: "PASS",
    missingSensorReferenceRejected: "PASS",
    crossTenantReadRejected: "PASS",
    crossTenantWriteRejected: "PASS",
  },
  observedAt: "2026-10-18T08:00:00.000Z",
};

test("accepts an exact-SHA synthetic PostgreSQL measurement receipt", () => {
  assert.equal(validateMeasurementReceipt(structuredClone(base), sha, suiteHash).candidateSha, sha);
});

test("rejects a receipt for another candidate SHA", () => {
  assert.throws(
    () => validateMeasurementReceipt(structuredClone(base), "c".repeat(40), suiteHash),
    /candidateSha does not match/,
  );
});

test("rejects a missing isolation or calibration gate", () => {
  const receipt = structuredClone(base);
  receipt.gates.crossTenantWriteRejected = "FAIL";
  receipt.gates.persistedError = undefined;
  assert.throws(
    () => validateMeasurementReceipt(receipt, sha, suiteHash),
    /crossTenantWriteRejected.*persistedError|persistedError.*crossTenantWriteRejected/,
  );
});

test("rejects production contact or a non-disposable database", () => {
  const receipt = structuredClone(base);
  receipt.productionDataTouched = true;
  receipt.database = "hrb_production";
  assert.throws(
    () => validateMeasurementReceipt(receipt, sha, suiteHash),
    /productionDataTouched.*database|database.*productionDataTouched/,
  );
});

test("rejects changed units, tolerance or an unbound suite digest", () => {
  const receipt = structuredClone(base);
  receipt.measurementUnit = "cm";
  receipt.tolerancePercent = 10;
  receipt.testSuiteSha256 = "not-a-hash";
  assert.throws(
    () => validateMeasurementReceipt(receipt, sha, suiteHash),
    /measurementUnit.*tolerancePercent.*testSuiteSha256|testSuiteSha256.*measurementUnit/,
  );
});

test("rejects a well-formed digest from a different acceptance suite", () => {
  const receipt = structuredClone(base);
  receipt.testSuiteSha256 = "c".repeat(64);
  assert.throws(
    () => validateMeasurementReceipt(receipt, sha, suiteHash),
    /testSuiteSha256 does not match the checked-out test suite/,
  );
});

test("fails closed when the checked-out suite digest is unavailable", () => {
  assert.throws(
    () => validateMeasurementReceipt(structuredClone(base), sha, undefined),
    /expected test suite SHA-256 digest is required/,
  );
});

