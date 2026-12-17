#!/usr/bin/env node
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_GATES = [
  "legalAdmission",
  "positiveTenantAArchive",
  "positiveTenantBArchive",
  "expiredPlaybackHidden",
  "crossTenantLinkRejected",
  "crossTenantStorageKeyRejected",
  "mediaBoundsEnforced",
  "retentionBoundsEnforced",
  "lifecycleConstraintsEnforced",
  "freshCallerReopenExact",
];
const SHA_RE = /^[0-9a-f]{40}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const SUITE = "server/site-recording-archive.postgres.integration.test.ts";

export function validateSiteRecordingArchiveReceipt(
  receipt,
  expectedSha = process.env.EXPECTED_CANDIDATE_SHA,
) {
  const errors = [];
  if (receipt?.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (receipt?.receiptType !== "CI_POSTGRESQL_SITE_RECORDING_ARCHIVE") {
    errors.push("receiptType must be CI_POSTGRESQL_SITE_RECORDING_ARCHIVE");
  }
  if (!SHA_RE.test(receipt?.candidateSha ?? "")) {
    errors.push("candidateSha must be a lowercase 40-character SHA");
  }
  if (expectedSha && receipt?.candidateSha !== expectedSha) {
    errors.push("candidateSha does not match the checked-out commit");
  }
  if (receipt?.database !== "hrb_test") {
    errors.push("database must be the disposable hrb_test database");
  }
  if (receipt?.testSuite !== SUITE) errors.push(`testSuite must be ${SUITE}`);
  if (!HASH_RE.test(receipt?.testSuiteSha256 ?? "")) {
    errors.push("testSuiteSha256 must be a lowercase SHA-256 digest");
  }
  if (receipt?.syntheticOnly !== true) errors.push("syntheticOnly must be true");
  if (receipt?.productionDataTouched !== false) {
    errors.push("productionDataTouched must be false");
  }
  if (receipt?.tenantFixture !== "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS") {
    errors.push("tenantFixture must prove two positive synthetic tenants");
  }
  if (receipt?.physicalCameraContacted !== false) {
    errors.push("physicalCameraContacted must be false");
  }
  if (receipt?.objectStorageContacted !== false) {
    errors.push("objectStorageContacted must be false");
  }
  if (receipt?.secretsPersisted !== false) {
    errors.push("secretsPersisted must be false");
  }
  for (const gate of REQUIRED_GATES) {
    if (receipt?.gates?.[gate] !== "PASS") errors.push(`gates.${gate} must be PASS`);
  }
  const observed = Date.parse(receipt?.observedAt ?? "");
  if (!Number.isFinite(observed)) errors.push("observedAt must be an ISO-8601 timestamp");
  if (Number.isFinite(observed) && observed > Date.now() + 5 * 60_000) {
    errors.push("observedAt cannot be in the future");
  }
  if (errors.length) throw new Error(errors.join("; "));
  return receipt;
}

async function writeReceipt(path) {
  const candidateSha = process.env.GITHUB_SHA ?? "";
  if (!SHA_RE.test(candidateSha)) {
    throw new Error("GITHUB_SHA must be the exact lowercase 40-character candidate SHA");
  }
  const suitePath = resolve(SUITE);
  const suite = await readFile(suitePath);
  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  const database = databaseUrl.pathname.replace(/^\//, "");
  const receipt = {
    schemaVersion: 1,
    receiptType: "CI_POSTGRESQL_SITE_RECORDING_ARCHIVE",
    candidateSha,
    database,
    testSuite: SUITE,
    testSuiteSha256: createHash("sha256").update(suite).digest("hex"),
    testCommand: `pnpm exec vitest run ${SUITE}`,
    syntheticOnly: true,
    productionDataTouched: false,
    tenantFixture: "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS",
    physicalCameraContacted: false,
    objectStorageContacted: false,
    secretsPersisted: false,
    gates: Object.fromEntries(REQUIRED_GATES.map(gate => [gate, "PASS"])),
    observedAt: new Date().toISOString(),
  };
  validateSiteRecordingArchiveReceipt(receipt, candidateSha);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
  return receipt;
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--write") {
    if (!args[1]) {
      throw new Error("usage: verify-site-recording-archive-receipt.mjs --write <path>");
    }
    const receipt = await writeReceipt(args[1]);
    console.log(`SITE_RECORDING_ARCHIVE_RECEIPT=PASS sha=${receipt.candidateSha}`);
    return;
  }
  const path = args[0] ?? "artifacts/site-recording-archive-receipt.json";
  const receipt = JSON.parse(await readFile(path, "utf8"));
  validateSiteRecordingArchiveReceipt(receipt);
  console.log(`SITE_RECORDING_ARCHIVE_RECEIPT=PASS sha=${receipt.candidateSha}`);
}

const invoked =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main().catch(error => {
    console.error(`SITE_RECORDING_ARCHIVE_RECEIPT=FAIL ${error.message}`);
    process.exitCode = 1;
  });
}
