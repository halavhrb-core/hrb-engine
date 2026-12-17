import assert from "node:assert/strict";
import test from "node:test";
import { validateTenantIsolationReceipt } from "./verify-tenant-isolation-receipt.mjs";

const SHA = "a".repeat(40);
const base = () => ({
  schemaVersion: 1,
  receiptType: "CI_POSTGRESQL_SYNTHETIC",
  candidateSha: SHA,
  database: "hrb_test",
  testSuite: "server/tenant-isolation.postgres.integration.test.ts",
  testSuiteSha256: "b".repeat(64),
  syntheticOnly: true,
  productionDataTouched: false,
  tenantFixture: "TWO_DISTINCT_RUNTIME_GENERATED_TENANTS",
  gates: {
    activeMembershipResolution: "PASS",
    sameTenantCreate: "PASS",
    sameTenantRead: "PASS",
    sameTenantUpdate: "PASS",
    sameTenantDelete: "PASS",
    crossTenantRead: "PASS",
    crossTenantUpdate: "PASS",
    crossTenantDelete: "PASS",
    aggregateIsolation: "PASS",
    nonAdminDelete: "PASS",
    concurrentMutationIsolation: "PASS",
  },
  observedAt: "2026-10-17T23:10:00.000Z",
});

test("accepts an exact-SHA synthetic PostgreSQL receipt", () => {
  assert.equal(validateTenantIsolationReceipt(base(), SHA).candidateSha, SHA);
});

test("rejects a receipt from another commit", () => {
  assert.throws(() => validateTenantIsolationReceipt(base(), "c".repeat(40)), /does not match/);
});

test("rejects customer or production data contact", () => {
  assert.throws(() => validateTenantIsolationReceipt({ ...base(), productionDataTouched: true }, SHA), /productionDataTouched/);
  assert.throws(() => validateTenantIsolationReceipt({ ...base(), syntheticOnly: false }, SHA), /syntheticOnly/);
});

test("rejects a missing or failed isolation gate", () => {
  const missing = base();
  delete missing.gates.crossTenantDelete;
  assert.throws(() => validateTenantIsolationReceipt(missing, SHA), /crossTenantDelete/);
  const failed = base();
  failed.gates.concurrentMutationIsolation = "FAIL";
  assert.throws(() => validateTenantIsolationReceipt(failed, SHA), /concurrentMutationIsolation/);
});

test("rejects a non-disposable database or unbound suite", () => {
  assert.throws(() => validateTenantIsolationReceipt({ ...base(), database: "hrb_live" }, SHA), /hrb_test/);
  assert.throws(() => validateTenantIsolationReceipt({ ...base(), testSuiteSha256: "unknown" }, SHA), /SHA-256/);
});
