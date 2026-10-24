import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { assessBackupRestoreReceipt } from "./verify-backup-restore-receipt.mjs";

const NOW = Date.parse("2026-10-20T19:10:00.000Z");
const SHA = "a".repeat(40);
const valid = {
  schemaVersion: 2,
  candidateSha: SHA,
  backupSha256: "b".repeat(64),
  backupBytes: 4096,
  restoreListSha256: "d".repeat(64),
  restoreListEntryCount: 42,
  restoredFromBackupSha256: "b".repeat(64),
  sourceDatabase: "hrb_test",
  restoreDatabase: "hrb_restore_test",
  sourceTableCount: 42,
  restoredTableCount: 42,
  restoredMarker: "synthetic-backup-restore-evidence",
  restoredIntegrationTests: "PASS",
  migrationsPlan: "UP_VERIFY_DOWN_PASS",
  rollbackPlan: "APPLICATION_ONLY_FORWARD_MIGRATIONS_RETAINED",
  observedAt: "2026-10-20T19:09:00.000Z",
};

const options = {
  nowMs: NOW,
  expectedCandidateSha: SHA,
  expectedSourceDatabase: "hrb_test",
};

describe("backup/restore receipt", () => {
  it("accepts a recent exact-SHA isolated structured restore proof", () => {
    assert.equal(assessBackupRestoreReceipt(valid, options).pass, true);
  });
  it("CLI fails closed without or with mismatched expected SHA", () => {
    const root = mkdtempSync(join(tmpdir(), "hrb-backup-receipt-"));
    const receipt = join(root, "receipt.json");
    writeFileSync(receipt, JSON.stringify({
      ...valid,
      observedAt: new Date().toISOString(),
    }));
    const script = fileURLToPath(new URL("./verify-backup-restore-receipt.mjs", import.meta.url));
    const run = expectedCandidateSha => spawnSync(process.execPath, [script, receipt], {
      encoding: "utf8",
      env: {
        ...process.env,
        EXPECTED_CANDIDATE_SHA: expectedCandidateSha,
        EXPECTED_SOURCE_DATABASE: "hrb_test",
      },
    });
    assert.equal(run(undefined).status, 1);
    assert.equal(run("c".repeat(40)).status, 1);
    assert.equal(run(SHA).status, 0);
  });

  for (const [name, patch, optionPatch, failure] of [
    ["missing expected head", {}, { expectedCandidateSha: undefined }, "expectedCandidateSha"],
    ["candidate mismatch", { candidateSha: "c".repeat(40) }, {}, "exactCandidateSha"],
    ["missing expected source database", {}, {
      expectedSourceDatabase: undefined,
    }, "expectedSourceDatabase"],
    ["source database does not match expected identity", {}, {
      expectedSourceDatabase: "hrb_production",
    }, "exactSourceDatabase"],
    ["missing source database", { sourceDatabase: undefined }, {}, "sourceDatabase"],
    ["case-folded same database", {
      sourceDatabase: "HRB_RESTORE_TEST",
      restoreDatabase: "hrb_restore_test",
    }, {}, "isolatedRestoreDatabase"],
    ["same database", { restoreDatabase: "hrb_test" }, {}, "isolatedRestoreDatabase"],
    ["digest mismatch", { restoredFromBackupSha256: "c".repeat(64) }, {}, "restoredDigestMatches"],
    ["empty backup", { backupBytes: 0 }, {}, "backupBytes"],
    ["missing restore list", { restoreListSha256: null }, {}, "restoreListDigest"],
    ["empty restore list", { restoreListEntryCount: 0 }, {}, "restoreListEntries"],
    ["table loss", { restoredTableCount: 41 }, {}, "restoredTableCountMatches"],
    ["missing marker", { restoredMarker: null }, {}, "markerRestored"],
    ["invalid candidate", { candidateSha: "HEAD" }, {}, "candidateSha"],
    ["stale evidence", { observedAt: "2026-10-18T19:09:00.000Z" }, {}, "recentObservation"],
  ]) {
    it(`rejects ${name}`, () => {
      const result = assessBackupRestoreReceipt(
        { ...valid, ...patch },
        { ...options, ...optionPatch },
      );
      assert.equal(result.pass, false);
      assert.ok(result.failures.includes(failure));
    });
  }
});

