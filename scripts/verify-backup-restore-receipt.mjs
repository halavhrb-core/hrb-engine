#!/usr/bin/env node
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const SHA1 = /^[0-9a-f]{40}$/i;
const SHA256 = /^[0-9a-f]{64}$/i;

export function assessBackupRestoreReceipt(input, options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const maxAgeMs = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
  const observedMs = Date.parse(input?.observedAt ?? "");
  const candidateSha = typeof input?.candidateSha === "string" ? input.candidateSha.toLowerCase() : null;
  const expectedCandidateSha = typeof options?.expectedCandidateSha === "string"
    ? options.expectedCandidateSha.toLowerCase() : null;
  const checks = {
    schemaVersion: input?.schemaVersion === 2,
    candidateSha: Boolean(candidateSha && SHA1.test(candidateSha)),
    expectedCandidateSha: Boolean(expectedCandidateSha && SHA1.test(expectedCandidateSha)),
    exactCandidateSha: Boolean(candidateSha && expectedCandidateSha &&
      SHA1.test(candidateSha) && SHA1.test(expectedCandidateSha) &&
      candidateSha === expectedCandidateSha),
    backupDigest: SHA256.test(input?.backupSha256 ?? ""),
    backupBytes: Number.isSafeInteger(input?.backupBytes) && input.backupBytes > 0,
    restoreListDigest: SHA256.test(input?.restoreListSha256 ?? ""),
    restoreListEntries: Number.isSafeInteger(input?.restoreListEntryCount) &&
      input.restoreListEntryCount > 0,
    restoredDigestMatches: SHA256.test(input?.restoredFromBackupSha256 ?? "") &&
      input.restoredFromBackupSha256.toLowerCase() === input.backupSha256?.toLowerCase(),
    sourceDatabase: typeof input?.sourceDatabase === "string" &&
      /^hrb_[a-z0-9_]+$/i.test(input.sourceDatabase),
    isolatedRestoreDatabase: typeof input?.restoreDatabase === "string" &&
      /^hrb_restore_[a-z0-9_]+$/i.test(input.restoreDatabase) &&
      typeof input?.sourceDatabase === "string" &&
      input.restoreDatabase.toLowerCase() !== input.sourceDatabase.toLowerCase(),
    sourceTablesPresent: Number.isInteger(input?.sourceTableCount) && input.sourceTableCount > 0,
    restoredTableCountMatches: Number.isInteger(input?.restoredTableCount) &&
      input.restoredTableCount === input.sourceTableCount,
    markerRestored: input?.restoredMarker === "synthetic-backup-restore-evidence",
    restoredIntegrationTests: input?.restoredIntegrationTests === "PASS",
    migrationsPlan: input?.migrationsPlan === "UP_VERIFY_DOWN_PASS",
    rollbackPlan: input?.rollbackPlan === "APPLICATION_ONLY_FORWARD_MIGRATIONS_RETAINED",
    recentObservation: Number.isFinite(observedMs) && observedMs <= nowMs &&
      nowMs - observedMs <= maxAgeMs,
  };
  const failures = Object.entries(checks).filter(([, value]) => !value).map(([name]) => name);
  return {
    schemaVersion: 2,
    candidateSha,
    expectedCandidateSha,
    checks,
    pass: failures.length === 0,
    failures,
    note: "A backup file alone is insufficient; acceptance requires exact expected-head binding, a non-empty structured dump, isolated restore, matching digest/table count, restored marker and tests on the restored database.",
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error("USAGE: EXPECTED_CANDIDATE_SHA=<40-hex> verify-backup-restore-receipt.mjs <receipt.json>");
    process.exitCode = 2;
  } else {
    const result = assessBackupRestoreReceipt(JSON.parse(fs.readFileSync(inputPath, "utf8")), {
      expectedCandidateSha: process.env.EXPECTED_CANDIDATE_SHA,
    });
    console.log(JSON.stringify(result, null, 2));
    if (!result.pass) process.exitCode = 1;
  }
}

