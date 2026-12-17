import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
  calculateOfflineReplayManifestSha256,
  validateOfflineReplayReceipt,
  verifyOfflineReplayManifest,
} from "./verify-offline-replay-receipt.mjs";

const sha = "a".repeat(40);
const gates = Object.fromEntries([
  "offlineRetryRecorded", "sqliteRestartRecovered", "jetStreamIngressAccepted",
  "registeredDeviceAdmitted", "normalizedOutputPublished", "outputMessageIdNamespaced",
  "edgePostIngressPublishCrashRecovered", "postgresqlDuplicateSuppressed",
  "secondNormalizedOutputSuppressed", "localSpoolDelivered",
  "disposableBrokerEndpointValidated",
].map(gate => [gate, "PASS"]));
const base = {
  schemaVersion: 1, receiptType: "CI_POSTGRESQL_NATS_OFFLINE_REPLAY",
  candidateSha: sha, database: "hrb_test", broker: "DISPOSABLE_NATS_JETSTREAM",
  brokerEndpointScope: "NUMERIC_LOOPBACK_ONLY",
  manifestFiles: [
    "hrb/bridges/nats/offline_spool.py",
    "hrb/bridges/nats/sensor_events.py",
    "hrb/bridges/nats/sensor_inbox.py",
    "hrb/bridges/nats/coordinator.py",
    "hrb/bridges/nats/test_offline_replay_postgres_nats.py",
  ],
  manifestSha256: "b".repeat(64), syntheticOnly: true,
  productionDataTouched: false, physicalDeviceContacted: false,
  gates, observedAt: "2026-10-18T20:00:00.000Z",
};

test("accepts exact-SHA disposable PostgreSQL and NATS replay evidence", () => {
  assert.equal(validateOfflineReplayReceipt(structuredClone(base), sha).candidateSha, sha);
});
test("rejects a receipt without numeric-loopback broker proof", () => {
  const receipt = structuredClone(base);
  delete receipt.brokerEndpointScope;
  receipt.gates.disposableBrokerEndpointValidated = undefined;
  assert.throws(
    () => validateOfflineReplayReceipt(receipt, sha),
    /brokerEndpointScope|disposableBrokerEndpointValidated/,
  );
});
test("rejects another candidate SHA", () => {
  assert.throws(() => validateOfflineReplayReceipt(structuredClone(base), "c".repeat(40)), /candidateSha mismatch/);
});
test("rejects incomplete post-publish crash and dedupe evidence", () => {
  const receipt = structuredClone(base);
  receipt.gates.edgePostIngressPublishCrashRecovered = "FAIL";
  receipt.gates.postgresqlDuplicateSuppressed = undefined;
  assert.throws(() => validateOfflineReplayReceipt(receipt, sha), /edgePostIngressPublishCrashRecovered|postgresqlDuplicateSuppressed/);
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



test("binds manifestSha256 to exact working-tree bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "hrb-offline-replay-"));
  try {
    for (const relative of base.manifestFiles) {
      const target = join(root, relative);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, `fixture:${relative}\n`);
    }
    const receipt = structuredClone(base);
    receipt.manifestSha256 = await calculateOfflineReplayManifestSha256(root);
    await assert.doesNotReject(() => verifyOfflineReplayManifest(receipt, root));
    await writeFile(join(root, base.manifestFiles[0]), "tampered\n");
    await assert.rejects(
      () => verifyOfflineReplayManifest(receipt, root),
      /manifestSha256 content mismatch/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
