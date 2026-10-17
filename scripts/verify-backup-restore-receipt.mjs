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
  const checks = {
    schemaVersion: input?.schemaVersion === 1,
    candidateSha: SHA1.test(input?.candidateSha ?? ""),
    backupDigest: SHA256.test(input?.backupSha256 ?? ""),
    restoredDigestMatches: SHA256.test(input?.restoredFromBackupSha256 ?? "") &&
      input.restoredFromBackupSha256.toLowerCase() === input.backupSha256?.toLowerCase(),
    isolatedRestoreDatabase: typeof input?.restoreDatabase === "string" &&
      /^hrb_restore_[a-z0-9_]+$/i.test(input.restoreDatabase) &&
      input.restoreDatabase !== input.sourceDatabase,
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
    schemaVersion: 1,
    candidateSha: input?.candidateSha ?? null,
    checks,
    pass: failures.length === 0,
    failures,
    note: "A backup file alone is insufficient; acceptance requires an isolated restore, matching digest/table count, restored marker and tests on the restored database.",
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error("USAGE: verify-backup-restore-receipt.mjs <receipt.json>");
    process.exitCode = 2;
  } else {
    const result = assessBackupRestoreReceipt(JSON.parse(fs.readFileSync(inputPath, "utf8")));
    console.log(JSON.stringify(result, null, 2));
    if (!result.pass) process.exitCode = 1;
  }
}
