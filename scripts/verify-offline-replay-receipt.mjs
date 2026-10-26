#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const FILES = [
  "hrb/bridges/nats/offline_spool.py",
  "hrb/bridges/nats/sensor_events.py",
  "hrb/bridges/nats/sensor_inbox.py",
  "hrb/bridges/nats/coordinator.py",
  "hrb/bridges/nats/test_offline_replay_postgres_nats.py",
];
const GATES = [
  "offlineRetryRecorded", "sqliteRestartRecovered", "jetStreamIngressAccepted",
  "registeredDeviceAdmitted", "normalizedOutputPublished", "outputMessageIdNamespaced",
  "edgePostIngressPublishCrashRecovered", "postgresqlDuplicateSuppressed",
  "secondNormalizedOutputSuppressed", "localSpoolDelivered",
  "disposableBrokerEndpointValidated",
];
const SHA_RE = /^[0-9a-f]{40}$/;
const HASH_RE = /^[0-9a-f]{64}$/;

export function validateOfflineReplayReceipt(receipt, expectedSha = process.env.EXPECTED_CANDIDATE_SHA) {
  const errors = [];
  if (receipt?.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (receipt?.receiptType !== "CI_POSTGRESQL_NATS_OFFLINE_REPLAY") errors.push("invalid receiptType");
  if (!SHA_RE.test(receipt?.candidateSha ?? "")) errors.push("invalid candidateSha");
  if (expectedSha && receipt?.candidateSha !== expectedSha) errors.push("candidateSha mismatch");
  if (receipt?.database !== "hrb_test") errors.push("database must be hrb_test");
  if (receipt?.broker !== "DISPOSABLE_NATS_JETSTREAM") errors.push("invalid broker");
  if (receipt?.brokerEndpointScope !== "NUMERIC_LOOPBACK_ONLY") errors.push("invalid brokerEndpointScope");
  if (JSON.stringify(receipt?.manifestFiles) !== JSON.stringify(FILES)) errors.push("manifestFiles mismatch");
  if (!HASH_RE.test(receipt?.manifestSha256 ?? "")) errors.push("invalid manifestSha256");
  if (receipt?.syntheticOnly !== true) errors.push("syntheticOnly must be true");
  if (receipt?.productionDataTouched !== false) errors.push("productionDataTouched must be false");
  if (receipt?.physicalDeviceContacted !== false) errors.push("physicalDeviceContacted must be false");
  for (const gate of GATES) if (receipt?.gates?.[gate] !== "PASS") errors.push(`gates.${gate} must be PASS`);
  const observed = Date.parse(receipt?.observedAt ?? "");
  if (!Number.isFinite(observed)) errors.push("observedAt must be ISO-8601");
  if (Number.isFinite(observed) && observed > Date.now() + 300000) errors.push("observedAt cannot be future");
  if (errors.length) throw new Error(errors.join("; "));
  return receipt;
}

export async function calculateOfflineReplayManifestSha256(repositoryRoot) {
  const digest = createHash("sha256");
  for (const relative of FILES) {
    digest.update(relative);
    digest.update("\0");
    digest.update(await readFile(resolve(repositoryRoot, relative)));
    digest.update("\0");
  }
  return digest.digest("hex");
}

export async function verifyOfflineReplayManifest(receipt, repositoryRoot) {
  const observed = await calculateOfflineReplayManifestSha256(repositoryRoot);
  if (receipt?.manifestSha256 !== observed) throw new Error("manifestSha256 content mismatch");
  return receipt;
}

async function main() {
  const args = process.argv.slice(2);
  const receipt = JSON.parse(await readFile(args[0] ?? "artifacts/offline-replay-receipt.json", "utf8"));
  validateOfflineReplayReceipt(receipt);
  const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
  await verifyOfflineReplayManifest(receipt, repositoryRoot);
  console.log(`OFFLINE_REPLAY_RECEIPT=PASS sha=${receipt.candidateSha}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(`OFFLINE_REPLAY_RECEIPT=FAIL ${error.message}`); process.exitCode = 1; });
}

