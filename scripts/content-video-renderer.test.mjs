import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { renderLocalContentVideo } from "../server/services/contentVideoRenderer.ts";

function createImage(outputPath, color) {
  execFileSync(
    "ffmpeg",
    ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `color=c=${color}:s=720x1280:d=0.04`, "-frames:v", "1", "-threads", "1", outputPath],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
}

test("renders a playable local Arabic-caption MP4 and proves idempotent replay", () => {
  const root = mkdtempSync(path.join(tmpdir(), "hrb-content-video-"));
  const outside = mkdtempSync(path.join(tmpdir(), "hrb-content-video-outside-"));
  try {
    const assets = path.join(root, "authorized-assets");
    mkdirSync(assets, { recursive: true });
    const first = path.join(assets, "product-front.png");
    const second = path.join(assets, "product-detail.png");
    const outsideImage = path.join(outside, "outside.png");
    createImage(first, "0x1e3a8a");
    createImage(second, "0xbe185d");
    createImage(outsideImage, "0xeab308");

    const input = {
      workspaceRoot: root,
      jobKey: "synthetic-product-ar-001",
      secondsPerScene: 2,
      scenes: [
        { imagePath: first, caption: "منتج موثوق لعملك اليومي" },
        { imagePath: second, caption: "راجع التفاصيل قبل التصدير" },
      ],
    };
    const firstReceipt = renderLocalContentVideo(input);
    assert.equal(firstReceipt.replayed, false);
    assert.equal(firstReceipt.publishState, "NOT_PUBLISHED");
    assert.equal(firstReceipt.output.container, "mp4");
    assert.equal(firstReceipt.output.video.codec, "h264");
    assert.equal(firstReceipt.output.video.width, 720);
    assert.equal(firstReceipt.output.video.height, 1280);
    assert.equal(firstReceipt.output.audio.codec, "aac");
    assert.ok(firstReceipt.output.durationSeconds >= 3.9 && firstReceipt.output.durationSeconds <= 4.1);
    assert.equal(firstReceipt.sources.length, 2);
    assert.ok(firstReceipt.sources.every(source => !path.isAbsolute(source.relativePath)));

    const videoPath = path.join(root, firstReceipt.output.relativePath);
    assert.ok(readFileSync(videoPath).length > 1_000);
    const replayReceipt = renderLocalContentVideo(input);
    assert.equal(replayReceipt.replayed, true);
    assert.equal(replayReceipt.videoSha256, firstReceipt.videoSha256);
    assert.equal(replayReceipt.requestSha256, firstReceipt.requestSha256);

    assert.throws(
      () => renderLocalContentVideo({ ...input, scenes: [{ imagePath: first, caption: "طلب مختلف" }] }),
      /CONTENT_VIDEO_IDEMPOTENCY_CONFLICT/,
    );
    assert.throws(
      () => renderLocalContentVideo({ ...input, jobKey: "outside-source", scenes: [{ imagePath: outsideImage, caption: "مرفوض" }] }),
      /CONTENT_VIDEO_SOURCE_OUTSIDE_WORKSPACE/,
    );

    process.stdout.write(`${JSON.stringify({
      acceptance: "PASS",
      scope: "synthetic-local-only",
      jobKey: firstReceipt.jobKey,
      requestSha256: firstReceipt.requestSha256,
      videoSha256: firstReceipt.videoSha256,
      bytes: firstReceipt.output.bytes,
      durationSeconds: firstReceipt.output.durationSeconds,
      video: firstReceipt.output.video,
      audio: firstReceipt.output.audio,
      replay: "PASS",
      conflict: "PASS",
      pathIsolation: "PASS",
      published: false,
    })}\n`);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("rejects invalid job, scene count and duration before rendering", () => {
  const root = mkdtempSync(path.join(tmpdir(), "hrb-content-video-validation-"));
  try {
    assert.throws(() => renderLocalContentVideo({ workspaceRoot: root, jobKey: "../escape", scenes: [] }), /CONTENT_VIDEO_JOB_KEY_INVALID/);
    assert.throws(() => renderLocalContentVideo({ workspaceRoot: root, jobKey: "empty", scenes: [] }), /CONTENT_VIDEO_SCENE_COUNT_INVALID/);
    assert.throws(
      () => renderLocalContentVideo({ workspaceRoot: root, jobKey: "duration", secondsPerScene: 11, scenes: [{ imagePath: root, caption: "x" }] }),
      /CONTENT_VIDEO_SCENE_DURATION_INVALID/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
