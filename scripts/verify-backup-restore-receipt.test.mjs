import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { assessBackupRestoreReceipt } from "./verify-backup-restore-receipt.mjs";

const NOW = Date.parse("2026-10-17T19:10:00.000Z");
const valid = {
  schemaVersion: 1,
  candidateSha: "a".repeat(40),
  backupSha256: "b".repeat(64),
  restoredFromBackupSha256: "b".repeat(64),
  sourceDatabase: "hrb_test",
  restoreDatabase: "hrb_restore_test",
  sourceTableCount: 42,
  restoredTableCount: 42,
  restoredMarker: "synthetic-backup-restore-evidence",
  restoredIntegrationTests: "PASS",
  migrationsPlan: "UP_VERIFY_DOWN_PASS",
  rollbackPlan: "APPLICATION_ONLY_FORWARD_MIGRATIONS_RETAINED",
  observedAt: "2026-10-17T19:09:00.000Z",
};

describe("backup/restore receipt", () => {
  it("accepts a recent exact-SHA isolated restore proof", () => {
    assert.equal(assessBackupRestoreReceipt(valid, { nowMs: NOW }).pass, true);
  });
  for (const [name, patch, failure] of [
    ["same database", { restoreDatabase: "hrb_test" }, "isolatedRestoreDatabase"],
    ["digest mismatch", { restoredFromBackupSha256: "c".repeat(64) }, "restoredDigestMatches"],
    ["table loss", { restoredTableCount: 41 }, "restoredTableCountMatches"],
    ["missing marker", { restoredMarker: null }, "markerRestored"],
    ["invalid candidate", { candidateSha: "HEAD" }, "candidateSha"],
    ["stale evidence", { observedAt: "2026-10-15T19:09:00.000Z" }, "recentObservation"],
  ]) {
    it(`rejects ${name}`, () => {
      const result = assessBackupRestoreReceipt({ ...valid, ...patch }, { nowMs: NOW });
      assert.equal(result.pass, false);
      assert.ok(result.failures.includes(failure));
    });
  }
});
