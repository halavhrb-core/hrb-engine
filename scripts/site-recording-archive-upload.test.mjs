import test from "node:test";
import assert from "node:assert/strict";
import { uploadSiteRecordingArchive } from "../client/src/lib/siteRecordingArchiveUpload.ts";

const blob = new Blob(["verified-site-recording"], {
  type: "video/webm",
});

test("uploads the exact prepared blob before finalizing", async () => {
  const calls = [];
  const result = await uploadSiteRecordingArchive({
    blob,
    linkId: "11111111-1111-4111-8111-111111111111",
    contentType: "video/webm",
    durationSeconds: 12,
    retentionDays: 7,
    prepare: async input => {
      calls.push(["prepare", input]);
      return {
        recordingId: "22222222-2222-4222-8222-222222222222",
        uploadUrl: "https://object.invalid/upload",
        requiredHeaders: { "content-type": "video/webm" },
      };
    },
    upload: async (url, init) => {
      calls.push(["upload", { url, ...init }]);
      return { ok: true, status: 200 };
    },
    finalize: async input => {
      calls.push(["finalize", input]);
      return { available: true };
    },
  });
  assert.deepEqual(calls.map(call => call[0]), [
    "prepare",
    "upload",
    "finalize",
  ]);
  assert.equal(calls[0][1].contentLength, blob.size);
  assert.equal(calls[1][1].body, blob);
  assert.equal(calls[1][1].headers["content-type"], "video/webm");
  assert.equal(
    result.recordingId,
    "22222222-2222-4222-8222-222222222222"
  );
});

test("does not finalize when object upload fails", async () => {
  let finalized = false;
  await assert.rejects(
    uploadSiteRecordingArchive({
      blob,
      linkId: "11111111-1111-4111-8111-111111111111",
      contentType: "video/webm",
      durationSeconds: 1,
      retentionDays: 1,
      prepare: async () => ({
        recordingId: "22222222-2222-4222-8222-222222222222",
        uploadUrl: "https://object.invalid/upload",
        requiredHeaders: {},
      }),
      upload: async () => ({ ok: false, status: 503 }),
      finalize: async () => {
        finalized = true;
      },
    }),
    /UPLOAD_HTTP_503/
  );
  assert.equal(finalized, false);
});

test("does not contact object storage when prepare fails", async () => {
  let uploaded = false;
  await assert.rejects(
    uploadSiteRecordingArchive({
      blob,
      linkId: "11111111-1111-4111-8111-111111111111",
      contentType: "video/webm",
      durationSeconds: 1,
      retentionDays: 1,
      prepare: async () => {
        throw new Error("NOT_ADMITTED");
      },
      upload: async () => {
        uploaded = true;
        return { ok: true, status: 200 };
      },
      finalize: async () => undefined,
    }),
    /NOT_ADMITTED/
  );
  assert.equal(uploaded, false);
});
