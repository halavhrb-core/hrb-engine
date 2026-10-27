import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import {
  SITE_RECORDING_PLAYBACK_MAX_TTL_SECONDS,
  SITE_RECORDING_PLAYBACK_SIGNING_MARGIN_SECONDS,
  siteRecordingPlaybackTtlSeconds,
} from "../server/siteRecordingPlaybackLease.ts";

const router = readFileSync(
  new URL("../server/routers/siteRecordingArchive.ts", import.meta.url),
  "utf8",
);
const storage = readFileSync(
  new URL("../server/storage.ts", import.meta.url),
  "utf8",
);
const now = new Date("2026-10-27T12:00:00.000Z");

test("caps long-lived recordings at five minutes", () => {
  assert.equal(SITE_RECORDING_PLAYBACK_MAX_TTL_SECONDS, 300);
  assert.equal(SITE_RECORDING_PLAYBACK_SIGNING_MARGIN_SECONDS, 5);
  assert.equal(
    siteRecordingPlaybackTtlSeconds("2026-10-27T12:30:00.000Z", now),
    300,
  );
});

test("shortens playback to the remaining retention minus signing margin", () => {
  assert.equal(
    siteRecordingPlaybackTtlSeconds("2026-10-27T12:00:12.000Z", now),
    7,
  );
  assert.equal(
    siteRecordingPlaybackTtlSeconds("2026-10-27T12:05:05.999Z", now),
    300,
  );
});

test("refuses expired, near-expiry and invalid timestamps", () => {
  for (const expiresAt of [
    "2026-10-27T11:59:59.999Z",
    "2026-10-27T12:00:05.999Z",
    "not-a-time",
    null,
  ]) {
    assert.equal(siteRecordingPlaybackTtlSeconds(expiresAt, now), 0);
  }
  assert.equal(
    siteRecordingPlaybackTtlSeconds(
      "2026-10-27T12:01:00.000Z",
      new Date("invalid"),
    ),
    0,
  );
});

test("mounted playback binds the signed capability to row retention", () => {
  assert.match(router, /SELECT r\.storage_key,r\.retention_expires_at/);
  assert.match(router, /siteRecordingPlaybackTtlSeconds\(/);
  assert.match(
    router,
    /createPresignedDownload\(key, expiresInSeconds\)/,
  );
  assert.match(router, /if \(!key \|\| expiresInSeconds < 1\) notFound\(\)/);
  assert.doesNotMatch(router, /expiresInSeconds:\s*300/);
});

test("storage rejects caller TTL expansion and signs the accepted TTL", () => {
  assert.match(
    storage,
    /expiresInSeconds > PRESIGNED_DOWNLOAD_TTL_SECONDS/,
  );
  assert.match(storage, /expiresIn:\s*expiresInSeconds/);
  assert.match(
    storage,
    /storageGetSignedUrl\(relKey, expiresInSeconds\)/,
  );
});
