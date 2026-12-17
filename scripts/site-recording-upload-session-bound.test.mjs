import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import {
  SITE_RECORDING_UPLOAD_MAX_TTL_SECONDS,
  SITE_RECORDING_UPLOAD_SIGNING_MARGIN_SECONDS,
  siteRecordingUploadTtlSeconds,
} from "../server/siteRecordingUploadLease.ts";

const router = readFileSync(
  new URL("../server/routers/siteRecordingArchive.ts", import.meta.url),
  "utf8",
);
const storage = readFileSync(
  new URL("../server/storage.ts", import.meta.url),
  "utf8",
);
const workflow = readFileSync(
  new URL("../.github/workflows/hrb-canonical-ci.yml", import.meta.url),
  "utf8",
);
const now = new Date("2026-11-04T07:00:00.000Z");

test("caps a long-lived session at the storage maximum", () => {
  assert.equal(SITE_RECORDING_UPLOAD_MAX_TTL_SECONDS, 900);
  assert.equal(SITE_RECORDING_UPLOAD_SIGNING_MARGIN_SECONDS, 5);
  assert.equal(
    siteRecordingUploadTtlSeconds("2026-11-04T08:00:00.000Z", now),
    900,
  );
});

test("shortens the upload capability to the live-session remainder", () => {
  assert.equal(
    siteRecordingUploadTtlSeconds("2026-11-04T07:00:12.000Z", now),
    7,
  );
});

test("refuses expired, near-expiry and invalid session timestamps", () => {
  for (const value of [
    "2026-11-04T06:59:59.999Z",
    "2026-11-04T07:00:05.999Z",
    "not-a-time",
    null,
  ]) {
    assert.equal(siteRecordingUploadTtlSeconds(value, now), 0);
  }
  assert.equal(
    siteRecordingUploadTtlSeconds(
      "2026-11-04T07:10:00.000Z",
      new Date("invalid"),
    ),
    0,
  );
});

test("archive preparation binds signing to the selected session expiry", () => {
  assert.match(router, /session_expires_at AS "sessionExpiresAt"/);
  assert.match(router, /siteRecordingUploadTtlSeconds\(/);
  assert.match(router, /if \(expiresInSeconds < 1\) notFound\(\)/);
  assert.match(
    router,
    /createPresignedUpload\(\{[\s\S]*expiresInSeconds,[\s\S]*\}\)/,
  );
});

test("storage validates and signs the requested bounded TTL", () => {
  assert.match(
    storage,
    /request\.expiresInSeconds \?\? PRESIGNED_UPLOAD_TTL_SECONDS/,
  );
  assert.match(
    storage,
    /expiresInSeconds > PRESIGNED_UPLOAD_TTL_SECONDS/,
  );
  assert.match(storage, /expiresIn:\s*expiresInSeconds/);
  assert.match(storage, /expiresInSeconds,\s*\n\s*\};/);
});

test("canonical CI executes the upload-session lifetime regression", () => {
  assert.match(
    workflow,
    /node --experimental-strip-types --test scripts\/site-recording-upload-session-bound\.test\.mjs/,
  );
});
