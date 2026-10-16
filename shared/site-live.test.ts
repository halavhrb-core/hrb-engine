import assert from "node:assert/strict";
import test from "node:test";
import {
  SITE_LOCAL_RECORDING_MAX_SECONDS,
  chooseSiteRecordingMime,
  siteRecordingCapability,
  siteRecordingExtension,
  siteRecordingFilename,
  shouldDownloadSiteRecording,
} from "./site-live.ts";

test("selects the first browser-supported recording type", () => {
  assert.equal(
    chooseSiteRecordingMime(type => type === "video/webm;codecs=vp8"),
    "video/webm;codecs=vp8"
  );
  assert.equal(chooseSiteRecordingMime(() => false), undefined);
});

test("keeps local recording bounded and does not claim server retention", () => {
  assert.deepEqual(siteRecordingCapability(true), {
    mode: "LOCAL_DOWNLOAD",
    maxDurationSeconds: SITE_LOCAL_RECORDING_MAX_SECONDS,
    serverStored: false,
    serverPlayback: false,
    retentionEnforcedByHrb: false,
  });
  assert.equal(SITE_LOCAL_RECORDING_MAX_SECONDS, 900);
});

test("disabled recording exposes no recording duration", () => {
  assert.deepEqual(siteRecordingCapability(false), {
    mode: "DISABLED",
    maxDurationSeconds: 0,
    serverStored: false,
    serverPlayback: false,
    retentionEnforcedByHrb: false,
  });
});

test("uses the actual recorder type for a deterministic extension", () => {
  assert.equal(siteRecordingExtension("video/mp4"), "mp4");
  assert.equal(siteRecordingExtension("video/webm;codecs=vp8"), "webm");
  assert.equal(
    siteRecordingFilename(123456, "video/mp4;codecs=avc1"),
    "hrb-site-123456.mp4"
  );
});

test("recorder errors remain fail-closed even if stop emits bytes", () => {
  assert.equal(
    shouldDownloadSiteRecording({ recorderFailed: true, bytes: 1024 }),
    false
  );
  assert.equal(
    shouldDownloadSiteRecording({ recorderFailed: false, bytes: 0 }),
    false
  );
  assert.equal(
    shouldDownloadSiteRecording({ recorderFailed: false, bytes: 1024 }),
    true
  );
});
