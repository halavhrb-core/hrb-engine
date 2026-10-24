import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import {
  SITE_RECORDING_DELETE_LEASE_MS,
  isSiteRecordingDeletionClaimable,
  siteRecordingDeleteLeaseCutoff,
} from "../server/siteRecordingDeletionLease.ts";

const router = readFileSync("server/routers/siteRecordingArchive.ts", "utf8");
const migration = readFileSync(
  "drizzle/0079_site_recording_delete_lease.sql",
  "utf8",
);
const now = new Date("2026-10-24T00:00:00.000Z");

test("only expired deletion claims can be recovered", () => {
  assert.equal(SITE_RECORDING_DELETE_LEASE_MS, 15 * 60 * 1000);
  assert.equal(
    siteRecordingDeleteLeaseCutoff(now).toISOString(),
    "2026-10-23T23:45:00.000Z",
  );
  assert.equal(
    isSiteRecordingDeletionClaimable(
      { status: "DELETING", deleteClaimedAt: "2026-10-23T23:44:59.999Z" },
      now,
    ),
    true,
  );
  assert.equal(
    isSiteRecordingDeletionClaimable(
      { status: "DELETING", deleteClaimedAt: "2026-10-23T23:45:00.001Z" },
      now,
    ),
    false,
  );
  assert.equal(
    isSiteRecordingDeletionClaimable(
      { status: "DELETING", deleteClaimedAt: null },
      now,
    ),
    false,
  );
});

test("available and failed deletes remain immediately claimable", () => {
  assert.equal(isSiteRecordingDeletionClaimable({ status: "AVAILABLE" }, now), true);
  assert.equal(
    isSiteRecordingDeletionClaimable({ status: "DELETE_FAILED" }, now),
    true,
  );
  assert.equal(isSiteRecordingDeletionClaimable({ status: "DELETED" }, now), false);
  assert.equal(isSiteRecordingDeletionClaimable({ status: "UPLOADING" }, now), false);
});

test("router stamps, clears and bounds deletion claims", () => {
  assert.equal((router.match(/SET status='DELETING',delete_claimed_at=now\(\)/g) ?? []).length, 2);
  assert.equal((router.match(/status='DELETING' AND delete_claimed_at<=\$\{staleDeleteClaim\}/g) ?? []).length, 2);
  assert.equal((router.match(/delete_claimed_at=NULL/g) ?? []).length, 4);
  assert.equal((router.match(/AND delete_claimed_at=\$\{/g) ?? []).length, 4);
  assert.match(router, /RETURNING storage_key,delete_claimed_at/);
  assert.match(router, /FOR UPDATE SKIP LOCKED/);
  assert.match(router, /await deleteStoredObject\(row\.storage_key\)/);
});

test("database lifecycle requires a timestamp only while deleting", () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS delete_claimed_at timestamptz/);
  assert.match(migration, /SET delete_claimed_at = now\(\)[\s\S]*status = 'DELETING'/);
  assert.match(
    migration,
    /status = 'DELETING'[\s\S]*delete_claimed_at IS NOT NULL[\s\S]*deleted_at IS NULL/,
  );
  assert.match(
    migration,
    /status IN \('AVAILABLE','DELETE_FAILED'\)[\s\S]*delete_claimed_at IS NULL/,
  );
  assert.match(
    migration,
    /status = 'DELETED'[\s\S]*delete_claimed_at IS NULL[\s\S]*deleted_at IS NOT NULL/,
  );
});
