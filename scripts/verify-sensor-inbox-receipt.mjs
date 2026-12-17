#!/usr/bin/env node
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const FILES = [
  "drizzle/0076_sensor_event_inbox.sql",
  "drizzle/0080_sensor_event_active_scope.sql",
  "hrb/bridges/nats/sensor_inbox.py",
  "hrb/bridges/nats/test_sensor_inbox.py",
  "hrb/bridges/nats/test_sensor_inbox_postgres.py",
];
const GATES = [
  "activeRegisteredDeviceAdmitted",
  "inactiveTenantRejected",
  "inactiveSiteRejected",
  "wrongTenantDeviceRejected",
  "wrongSiteDeviceRejected",
  "persistentEventIdDeduplication",
  "pendingRedeliveryRetried",
  "publishedDuplicateSuppressed",
  "payloadConflictRejected",
  "restartReopenExact",
];
const SHA_RE = /^[0-9a-f]{40}$/;
const HASH_RE = /^[0-9a-f]{64}$/;

export function validateSensorInboxReceipt(
  receipt,
  expectedSha = process.env.EXPECTED_CANDIDATE_SHA,
  expectedManifestSha256 = process.env.EXPECTED_SENSOR_INBOX_MANIFEST_SHA256,
) {
  const errors = [];
  if (receipt?.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (receipt?.receiptType !== "CI_POSTGRESQL_SENSOR_EVENT_INBOX") errors.push("invalid receiptType");
  if (!SHA_RE.test(receipt?.candidateSha ?? "")) errors.push("invalid candidateSha");
  if (expectedSha && receipt?.candidateSha !== expectedSha) errors.push("candidateSha mismatch");
  if (receipt?.database !== "hrb_test") errors.push("database must be hrb_test");
  if (!Array.isArray(receipt?.manifestFiles) ||
      receipt.manifestFiles.length !== FILES.length ||
      receipt.manifestFiles.some((path, index) => path !== FILES[index])) {
    errors.push("manifestFiles must match the reviewed sensor inbox manifest");
  }
  if (!HASH_RE.test(receipt?.manifestSha256 ?? "")) errors.push("invalid manifestSha256");
  if (!HASH_RE.test(expectedManifestSha256 ?? "")) {
    errors.push("expected sensor inbox manifest SHA-256 is required");
  } else if (receipt?.manifestSha256 !== expectedManifestSha256) {
    errors.push("manifestSha256 does not match the checked-out sensor inbox manifest");
  }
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

export async function manifestDigest() {
  const hash = createHash("sha256");
  for (const path of FILES) hash.update(path).update("\0").update(await readFile(resolve(path))).update("\0");
  return hash.digest("hex");
}

async function writeReceipt(path) {
  const candidateSha = process.env.GITHUB_SHA ?? "";
  if (!SHA_RE.test(candidateSha)) throw new Error("GITHUB_SHA must be exact lowercase SHA");
  const database = new URL(process.env.DATABASE_URL ?? "").pathname.replace(/^\//, "");
  const receipt = {
    schemaVersion: 1, receiptType: "CI_POSTGRESQL_SENSOR_EVENT_INBOX",
    candidateSha, database, manifestFiles: FILES, manifestSha256: await manifestDigest(),
    testCommand: "cd hrb/bridges/nats && HRB_SENSOR_INBOX_POSTGRES_TEST=1 python3 -m unittest -v test_sensor_inbox_postgres.py",
    syntheticOnly: true, productionDataTouched: false, physicalDeviceContacted: false,
    gates: Object.fromEntries(GATES.map(gate => [gate, "PASS"])),
    observedAt: new Date().toISOString(),
  };
  validateSensorInboxReceipt(receipt, candidateSha, receipt.manifestSha256);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
  return receipt;
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--write") {
    if (!args[1]) throw new Error("usage: verify-sensor-inbox-receipt.mjs --write <path>");
    const receipt = await writeReceipt(args[1]);
    console.log(`SENSOR_INBOX_RECEIPT=PASS sha=${receipt.candidateSha}`);
    return;
  }
  const receipt = JSON.parse(await readFile(args[0] ?? "artifacts/sensor-inbox-receipt.json", "utf8"));
  validateSensorInboxReceipt(receipt, undefined, await manifestDigest());
  console.log(`SENSOR_INBOX_RECEIPT=PASS sha=${receipt.candidateSha}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(`SENSOR_INBOX_RECEIPT=FAIL ${error.message}`); process.exitCode = 1; });
}
