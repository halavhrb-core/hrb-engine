import assert from "node:assert/strict";
import test from "node:test";
import { FILES, validateSensorInboxReceipt } from "./verify-sensor-inbox-receipt.mjs";

const sha = "a".repeat(40);
const manifest = "b".repeat(64);
const gates = Object.fromEntries([
  "activeRegisteredDeviceAdmitted", "inactiveTenantRejected", "inactiveSiteRejected",
  "wrongTenantDeviceRejected", "wrongSiteDeviceRejected", "persistentEventIdDeduplication",
  "pendingRedeliveryRetried", "publishedDuplicateSuppressed", "payloadConflictRejected",
  "restartReopenExact",
].map(gate => [gate, "PASS"]));
const base = {
  schemaVersion: 1, receiptType: "CI_POSTGRESQL_SENSOR_EVENT_INBOX",
  candidateSha: sha, database: "hrb_test", manifestFiles: FILES,
  manifestSha256: manifest, syntheticOnly: true, productionDataTouched: false,
  physicalDeviceContacted: false, gates, observedAt: "2026-10-18T19:00:00.000Z",
};

test("accepts an exact-SHA, exact-manifest disposable sensor inbox receipt", () => {
  assert.equal(validateSensorInboxReceipt(structuredClone(base), sha, manifest).candidateSha, sha);
});
test("fails closed without the independently computed manifest digest", () => {
  assert.throws(() => validateSensorInboxReceipt(structuredClone(base), sha, undefined), /expected sensor inbox manifest/);
});
test("rejects a fabricated but well-formed manifest digest", () => {
  const receipt = structuredClone(base);
  receipt.manifestSha256 = "f".repeat(64);
  assert.throws(() => validateSensorInboxReceipt(receipt, sha, manifest), /does not match/);
});
test("requires migration 0080 and the active-scope unit contract in the exact manifest", () => {
  const receipt = structuredClone(base);
  receipt.manifestFiles = receipt.manifestFiles.filter(path => !path.includes("0080") && !path.endsWith("test_sensor_inbox.py"));
  assert.throws(() => validateSensorInboxReceipt(receipt, sha, manifest), /manifestFiles/);
});
test("rejects another candidate SHA", () => {
  assert.throws(() => validateSensorInboxReceipt(structuredClone(base), "c".repeat(40), manifest), /candidateSha mismatch/);
});
test("rejects missing inactive tenant or inactive site proof", () => {
  const receipt = structuredClone(base);
  receipt.gates.inactiveTenantRejected = "FAIL";
  receipt.gates.inactiveSiteRejected = undefined;
  assert.throws(() => validateSensorInboxReceipt(receipt, sha, manifest), /inactiveTenantRejected|inactiveSiteRejected/);
});
test("rejects incomplete device and dedupe proof", () => {
  const receipt = structuredClone(base);
  receipt.gates.wrongTenantDeviceRejected = "FAIL";
  receipt.gates.persistentEventIdDeduplication = undefined;
  assert.throws(() => validateSensorInboxReceipt(receipt, sha, manifest), /wrongTenantDeviceRejected|persistentEventIdDeduplication/);
});
test("rejects production or physical-device contact", () => {
  const receipt = structuredClone(base);
  receipt.database = "hrb"; receipt.productionDataTouched = true; receipt.physicalDeviceContacted = true;
  assert.throws(() => validateSensorInboxReceipt(receipt, sha, manifest), /database|productionDataTouched|physicalDeviceContacted/);
});
test("rejects a malformed manifest or future observation", () => {
  const receipt = structuredClone(base);
  receipt.manifestSha256 = "bad"; receipt.observedAt = "2999-01-01T00:00:00.000Z";
  assert.throws(() => validateSensorInboxReceipt(receipt, sha, manifest), /manifestSha256|future/);
});
