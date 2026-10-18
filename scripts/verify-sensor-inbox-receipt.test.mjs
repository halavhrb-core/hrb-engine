import assert from "node:assert/strict";
import test from "node:test";
import { validateSensorInboxReceipt } from "./verify-sensor-inbox-receipt.mjs";

const sha = "a".repeat(40);
const gates = Object.fromEntries([
  "activeRegisteredDeviceAdmitted", "wrongTenantDeviceRejected", "wrongSiteDeviceRejected",
  "persistentEventIdDeduplication", "pendingRedeliveryRetried", "publishedDuplicateSuppressed",
  "payloadConflictRejected", "restartReopenExact",
].map(gate => [gate, "PASS"]));
const base = {
  schemaVersion: 1, receiptType: "CI_POSTGRESQL_SENSOR_EVENT_INBOX",
  candidateSha: sha, database: "hrb_test", manifestSha256: "b".repeat(64),
  syntheticOnly: true, productionDataTouched: false, physicalDeviceContacted: false,
  gates, observedAt: "2026-10-18T19:00:00.000Z",
};

test("accepts an exact-SHA disposable sensor inbox receipt", () => {
  assert.equal(validateSensorInboxReceipt(structuredClone(base), sha).candidateSha, sha);
});
test("rejects another candidate SHA", () => {
  assert.throws(() => validateSensorInboxReceipt(structuredClone(base), "c".repeat(40)), /candidateSha mismatch/);
});
test("rejects incomplete device and dedupe proof", () => {
  const receipt = structuredClone(base);
  receipt.gates.wrongTenantDeviceRejected = "FAIL";
  receipt.gates.persistentEventIdDeduplication = undefined;
  assert.throws(() => validateSensorInboxReceipt(receipt, sha), /wrongTenantDeviceRejected|persistentEventIdDeduplication/);
});
test("rejects production or physical-device contact", () => {
  const receipt = structuredClone(base);
  receipt.database = "hrb"; receipt.productionDataTouched = true; receipt.physicalDeviceContacted = true;
  assert.throws(() => validateSensorInboxReceipt(receipt, sha), /database|productionDataTouched|physicalDeviceContacted/);
});
test("rejects an unbound manifest or future observation", () => {
  const receipt = structuredClone(base);
  receipt.manifestSha256 = "bad"; receipt.observedAt = "2999-01-01T00:00:00.000Z";
  assert.throws(() => validateSensorInboxReceipt(receipt, sha), /manifestSha256|future/);
});
