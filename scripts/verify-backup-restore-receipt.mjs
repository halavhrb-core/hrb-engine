#!/usr/bin/env node
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const SHA1 = /^[0-9a-f]{40}$/i;
const SHA256 = /^[0-9a-f]{64}$/i;
const CI_RUN_ID = /^[1-9][0-9]{0,19}$/;
const CI_RUN_ATTEMPT = /^[1-9][0-9]{0,9}$/;

export function assessBackupRestoreReceipt(input, options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const maxAgeMs = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
  const observedMs = Date.parse(input?.observedAt ?? "");
  const candidateSha = typeof input?.candidateSha === "string" ? input.candidateSha.toLowerCase() : null;
  const expectedCandidateSha = typeof options?.expectedCandidateSha === "string"
    ? options.expectedCandidateSha.toLowerCase() : null;
  const sourceDatabase = typeof input?.sourceDatabase === "string"
    ? input.sourceDatabase.toLowerCase() : null;
  const expectedSourceDatabase = typeof options?.expectedSourceDatabase === "string"
    ? options.expectedSourceDatabase.toLowerCase() : null;
  const ciRunId = typeof input?.ciRunId === "string" ? input.ciRunId : null;
  const expectedCiRunId = typeof options?.expectedCiRunId === "string"
    ? options.expectedCiRunId : null;
  const ciRunAttempt = typeof input?.ciRunAttempt === "string" ? input.ciRunAttempt : null;
  const expectedCiRunAttempt = typeof options?.expectedCiRunAttempt === "string"
    ? options.expectedCiRunAttempt : null;
  const checks = {
    schemaVersion: input?.schemaVersion === 4,
    candidateSha: Boolean(candidateSha && SHA1.test(candidateSha)),
    expectedCandidateSha: Boolean(expectedCandidateSha && SHA1.test(expectedCandidateSha)),
    exactCandidateSha: Boolean(candidateSha && expectedCandidateSha &&
      SHA1.test(candidateSha) && SHA1.test(expectedCandidateSha) &&
      candidateSha === expectedCandidateSha),
    ciRunId: Boolean(ciRunId && CI_RUN_ID.test(ciRunId)),
    expectedCiRunId: Boolean(expectedCiRunId && CI_RUN_ID.test(expectedCiRunId)),
    exactCiRunId: Boolean(ciRunId && expectedCiRunId &&
      CI_RUN_ID.test(ciRunId) && CI_RUN_ID.test(expectedCiRunId) &&
      ciRunId === expectedCiRunId),
    ciRunAttempt: Boolean(ciRunAttempt && CI_RUN_ATTEMPT.test(ciRunAttempt)),
    expectedCiRunAttempt: Boolean(expectedCiRunAttempt && CI_RUN_ATTEMPT.test(expectedCiRunAttempt)),
    exactCiRunAttempt: Boolean(ciRunAttempt && expectedCiRunAttempt &&
      CI_RUN_ATTEMPT.test(ciRunAttempt) && CI_RUN_ATTEMPT.test(expectedCiRunAttempt) &&
      ciRunAttempt === expectedCiRunAttempt),
    backupDigest: SHA256.test(input?.backupSha256 ?? ""),
    backupBytes: Number.isSafeInteger(input?.backupBytes) && input.backupBytes > 0,
    restoreListDigest: SHA256.test(input?.restoreListSha256 ?? ""),
    restoreListEntries: Number.isSafeInteger(input?.restoreListEntryCount) &&
      input.restoreListEntryCount > 0,
    restoredDigestMatches: SHA256.test(input?.restoredFromBackupSha256 ?? "") &&
      input.restoredFromBackupSha256.toLowerCase() === input.backupSha256?.toLowerCase(),
    sourceDatabase: Boolean(sourceDatabase && /^hrb_[a-z0-9_]+$/i.test(sourceDatabase)),
    expectedSourceDatabase: Boolean(expectedSourceDatabase &&
      /^hrb_[a-z0-9_]+$/i.test(expectedSourceDatabase)),
    exactSourceDatabase: Boolean(sourceDatabase && expectedSourceDatabase &&
      sourceDatabase === expectedSourceDatabase),
    isolatedRestoreDatabase: typeof input?.restoreDatabase === "string" &&
      /^hrb_restore_[a-z0-9_]+$/i.test(input.restoreDatabase) &&
      sourceDatabase &&
      input.restoreDatabase.toLowerCase() !== sourceDatabase,
    sourceTablesPresent: Number.isInteger(input?.sourceTableCount) && input.sourceTableCount > 0,
    restoredTableCountMatches: Number.isInteger(input?.restoredTableCount) &&
      input.restoredTableCount === input.sourceTableCount,
    sourceDataFingerprint: SHA256.test(input?.sourceDataFingerprint ?? ""),
    restoredDataFingerprint: SHA256.test(input?.restoredDataFingerprint ?? ""),
    exactDataFingerprint: SHA256.test(input?.sourceDataFingerprint ?? "") &&
      SHA256.test(input?.restoredDataFingerprint ?? "") &&
      input.sourceDataFingerprint.toLowerCase() === input.restoredDataFingerprint.toLowerCase(),
    markerRestored: input?.restoredMarker === "synthetic-backup-restore-evidence",
    restoredIntegrationTests: input?.restoredIntegrationTests === "PASS",
    migrationsPlan: input?.migrationsPlan === "UP_VERIFY_DOWN_PASS",
    rollbackPlan: input?.rollbackPlan === "APPLICATION_ONLY_FORWARD_MIGRATIONS_RETAINED",
    recentObservation: Number.isFinite(observedMs) && observedMs <= nowMs &&
      nowMs - observedMs <= maxAgeMs,
  };
  const failures = Object.entries(checks).filter(([, value]) => !value).map(([name]) => name);
  return {
    schemaVersion: 4,
    candidateSha,
    ciRunId,
    expectedCiRunId,
    ciRunAttempt,
    expectedCiRunAttempt,
    expectedCandidateSha,
    sourceDatabase,
    expectedSourceDatabase,
    checks,
    pass: failures.length === 0,
    failures,
    note: "A backup file alone is insufficient; acceptance requires exact expected-head and CI run-attempt binding, a non-empty structured dump, isolated restore, matching backup and full-data fingerprints/table count, restored marker and tests on the restored database.",
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error("USAGE: EXPECTED_CANDIDATE_SHA=<40-hex> EXPECTED_SOURCE_DATABASE=<name> EXPECTED_GITHUB_RUN_ID=<decimal> EXPECTED_GITHUB_RUN_ATTEMPT=<decimal> verify-backup-restore-receipt.mjs <receipt.json>");
    process.exitCode = 2;
  } else {
    const result = assessBackupRestoreReceipt(JSON.parse(fs.readFileSync(inputPath, "utf8")), {
      expectedCandidateSha: process.env.EXPECTED_CANDIDATE_SHA,
      expectedSourceDatabase: process.env.EXPECTED_SOURCE_DATABASE,
      expectedCiRunId: process.env.EXPECTED_GITHUB_RUN_ID,
      expectedCiRunAttempt: process.env.EXPECTED_GITHUB_RUN_ATTEMPT,
    });
    console.log(JSON.stringify(result, null, 2));
    if (!result.pass) process.exitCode = 1;
  }
}
