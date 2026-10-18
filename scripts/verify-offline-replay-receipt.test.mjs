import assert from "node:assert/strict";
import test from "node:test";
import { validateOfflineReplayReceipt } from "./verify-offline-replay-receipt.mjs";

const sha = "a".repeat(40);
const gates = Object.fromEntries([
  "offlineRetryRecorded", "sqliteRestartRecovered", "jetStreamIngressAccepted",
  "registeredDeviceAdmitted", "normalizedOutputPublished", "outputMessageIdNamespaced",
  "postPublishCrashRecovered", "postgresqlDuplicateSuppressed",
  "secondNormalizedOutputSuppressed", "localSpoolDelivered",
].map(gate => [gate, "PASS"]));
const base = {
  schemaVersion: 1, receiptType: "CI_POSTGRESQL_NATS_OFFLINE_REPLAY",
  candidateSha: sha, database: "hrb_test", broker: "DISPOSABLE_NATS_JETSTREAM",
  manifestSha256: "b".repeat(64), syntheticOnly: true,
  productionDataTouched: false, physicalDeviceContacted: false,
  gates, observedAt: "2026-10-18T20:00:00.000Z",
};

test("accepts exact-SHA disposable PostgreSQL and NATS replay evidence", () => {
  assert.equal(validateOfflineReplayReceipt(structuredClone(base), sha).candidateSha, sha);
});
test("rejects another candidate SHA", () => {
  assert.throws(() => validateOfflineReplayReceipt(structuredClone(base), "c".repeat(40)), /candidateSha mismatch/);
});
test("rejects incomplete post-publish crash and dedupe evidence", () => {
  const receipt = structuredClone(base);
  receipt.gates.postPublishCrashRecovered = "FAIL";
  receipt.gates.postgresqlDuplicateSuppressed = undefined;
  assert.throws(() => validateOfflineReplayReceipt(receipt, sha), /postPublishCrashRecovered|postgresqlDuplicateSuppressed/);
});
test("rejects production, physical-device or wrong-broker evidence", () => {
  const receipt = structuredClone(base);
  receipt.broker = "PRODUCTION"; receipt.productionDataTouched = true; receipt.physicalDeviceContacted = true;
  assert.throws(() => validateOfflineReplayReceipt(receipt, sha), /broker|productionDataTouched|physicalDeviceContacted/);
});
test("rejects an unbound manifest or future observation", () => {
  const receipt = structuredClone(base);
  receipt.manifestSha256 = "bad"; receipt.observedAt = "2999-01-01T00:00:00.000Z";
  assert.throws(() => validateOfflineReplayReceipt(receipt, sha), /manifestSha256|future/);
});

