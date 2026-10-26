import assert from "node:assert/strict";
import test from "node:test";
import { EXECUTION_TRUTH_TERMS, buildExecutionTruth } from "../shared/execution-truth.ts";

test("the eight owner terms are fixed and each blocks promotion to the next claim", () => {
  assert.deepEqual(Object.values(EXECUTION_TRUTH_TERMS).map(term => term.labelAr), [
    "أمر", "محاولة", "إيصال", "محاكاة", "مفعل", "متصل", "مختبر", "منشور",
  ]);
  assert.ok(Object.values(EXECUTION_TRUTH_TERMS).every(term => term.doesNotProveAr.length > 10));
});

test("a command alone proves no attempt, receipt, connection, test or publication", () => {
  const truth = buildExecutionTruth({ commandRef: "W07", attempted: false, simulation: false });
  assert.equal(truth.stages.command.verified, true);
  for (const key of ["attempt", "receipt", "simulation", "enabled", "connected", "tested", "published"] as const) {
    assert.equal(truth.stages[key].verified, false);
  }
});

test("a declared but unexecuted PostgreSQL suite stays untested", () => {
  const truth = buildExecutionTruth({
    commandRef: "W07:postgresql", attempted: true, receiptRef: "source-contract:26/26", simulation: true,
    test: { scope: "POSTGRESQL", declared: 10, executed: 0, passed: 0 },
  });
  assert.equal(truth.stages.receipt.verified, true);
  assert.equal(truth.stages.simulation.verified, true);
  assert.equal(truth.stages.tested.verified, false);
  assert.deepEqual(truth.stages.tested.detail, { scope: "POSTGRESQL", declared: 10, executed: 0, passed: 0 });
});

test("configuration without authenticated round trip stays disconnected", () => {
  const truth = buildExecutionTruth({
    commandRef: "connector", attempted: true, simulation: false, enabledEvidenceRef: "config:connector-enabled",
    connection: { authenticated: true, roundTrip: false, receiptRef: "config-only" },
  });
  assert.equal(truth.stages.enabled.verified, true);
  assert.equal(truth.stages.connected.verified, false);
});

test("tests require executed equals passed plus a receipt", () => {
  const withoutReceipt = buildExecutionTruth({
    commandRef: "source", attempted: true, simulation: true,
    test: { scope: "SOURCE_CONTRACT", declared: 26, executed: 26, passed: 26 },
  });
  assert.equal(withoutReceipt.stages.tested.verified, false);
  const withReceipt = buildExecutionTruth({
    commandRef: "source", attempted: true, receiptRef: "attempt:1", simulation: true,
    test: { scope: "SOURCE_CONTRACT", declared: 26, executed: 26, passed: 26, receiptRef: "test:26/26" },
  });
  assert.equal(withReceipt.stages.tested.verified, true);
});

test("publication requires a destination receipt and exact deployed identity parity", () => {
  const mismatch = buildExecutionTruth({
    commandRef: "release", attempted: true, receiptRef: "build:1", simulation: false,
    publication: { target: "https://hrb.it.com", deployedSha: "abc", observedSha: "def", receiptRef: "health:1" },
  });
  assert.equal(mismatch.stages.published.verified, false);
  const exact = buildExecutionTruth({
    commandRef: "release", attempted: true, receiptRef: "build:1", simulation: false,
    publication: { target: "https://hrb.it.com", deployedSha: "abc", observedSha: "abc", receiptRef: "health:1" },
  });
  assert.equal(exact.stages.published.verified, true);
});

test("a receipt without an attempt and impossible test counts fail closed", () => {
  assert.throws(() => buildExecutionTruth({ commandRef: "bad", attempted: false, receiptRef: "receipt", simulation: false }), /RECEIPT_WITHOUT_ATTEMPT/);
  assert.throws(() => buildExecutionTruth({
    commandRef: "bad", attempted: true, simulation: false,
    test: { scope: "POSTGRESQL", declared: 4, executed: 5, passed: 5, receiptRef: "bad" },
  }), /TEST_COUNTS_INVALID/);
});
