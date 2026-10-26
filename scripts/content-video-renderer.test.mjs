import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

function createNarration(outputPath, frequency = 440) {
  execFileSync(
    "ffmpeg",
    [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-f",
      "lavfi",
      "-i",
      `sine=frequency=${frequency}:sample_rate=48000:duration=2`,
      "-c:a",
      "pcm_s16le",
      outputPath,
    ],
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
      executionMode: "SYNTHETIC",
      secondsPerScene: 2,
      scenes: [
        { imagePath: first, caption: "منتج موثوق لعملك اليومي" },
        { imagePath: second, caption: "راجع التفاصيل قبل التصدير" },
      ],
    };
    const firstReceipt = renderLocalContentVideo(input);
    assert.equal(firstReceipt.replayed, false);
    assert.equal(firstReceipt.publishState, "NOT_PUBLISHED");
    assert.equal(firstReceipt.truth.stages.attempt.verified, true);
    assert.equal(firstReceipt.truth.stages.receipt.verified, true);
    assert.equal(firstReceipt.truth.stages.simulation.verified, true);
    assert.equal(firstReceipt.truth.stages.connected.verified, false);
    assert.equal(firstReceipt.truth.stages.published.verified, false);
    assert.equal(firstReceipt.output.container, "mp4");
    assert.equal(firstReceipt.output.video.codec, "h264");
    assert.equal(firstReceipt.output.video.width, 720);
    assert.equal(firstReceipt.output.video.height, 1280);
    assert.equal(firstReceipt.output.audio.codec, "aac");
    assert.equal(firstReceipt.output.audio.source, "synthetic-silence");
    assert.ok(firstReceipt.output.durationSeconds >= 3.9 && firstReceipt.output.durationSeconds <= 4.1);
    assert.equal(firstReceipt.sources.length, 2);
    assert.ok(firstReceipt.sources.every(source => !path.isAbsolute(source.relativePath)));

    const videoPath = path.join(root, firstReceipt.output.relativePath);
    const previewPath = path.join(root, firstReceipt.review.previewRelativePath);
    const reviewPath = path.join(root, firstReceipt.review.htmlRelativePath);
    assert.ok(readFileSync(videoPath).length > 1_000);
    assert.ok(readFileSync(previewPath).length > 1_000);
    const reviewHtml = readFileSync(reviewPath, "utf8");
    assert.match(reviewHtml, /بانتظار مراجعة المالك — غير منشور/);
    assert.match(reviewHtml, /poster="preview.jpg"/);
    assert.doesNotMatch(reviewHtml, /https?:\/\//);
    assert.equal(firstReceipt.review.state, "AWAITING_OWNER_REVIEW");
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
      offlineReview: "PASS",
      published: false,
    })}\n`);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("normalizes authorized local narration and binds it to the receipt and offline review", () => {
  const root = mkdtempSync(path.join(tmpdir(), "hrb-content-video-narration-"));
  const outside = mkdtempSync(path.join(tmpdir(), "hrb-content-video-audio-outside-"));
  try {
    const assets = path.join(root, "authorized-assets");
    mkdirSync(assets, { recursive: true });
    const image = path.join(assets, "product.png");
    const narration = path.join(assets, "narration.wav");
    const changedNarration = path.join(assets, "changed.wav");
    const outsideNarration = path.join(outside, "outside.wav");
    createImage(image, "0x0f766e");
    createNarration(narration, 440);
    createNarration(changedNarration, 660);
    createNarration(outsideNarration, 880);

    const input = {
      workspaceRoot: root,
      jobKey: "authorized-narration-ar-001",
      executionMode: "AUTHORIZED_LOCAL",
      secondsPerScene: 3,
      narrationPath: narration,
      scenes: [{ imagePath: image, caption: "تعليق صوتي محلي للمراجعة" }],
    };
    const receipt = renderLocalContentVideo(input);
    assert.equal(receipt.output.audio.source, "authorized-local");
    assert.equal(receipt.truth.stages.simulation.verified, false);
    assert.equal(receipt.truth.stages.receipt.verified, true);
    assert.equal(receipt.output.audio.codec, "aac");
    assert.equal(receipt.output.audio.sampleRate, 48000);
    assert.equal(receipt.output.audio.sourceRelativePath, "authorized-assets/narration.wav");
    assert.match(receipt.output.audio.sourceSha256, /^[a-f0-9]{64}$/);
    assert.match(readFileSync(path.join(root, receipt.review.htmlRelativePath), "utf8"), /تعليق صوتي محلي مأذون/);

    assert.throws(
      () => renderLocalContentVideo({ ...input, narrationPath: changedNarration }),
      /CONTENT_VIDEO_IDEMPOTENCY_CONFLICT/,
    );
    assert.throws(
      () =>
        renderLocalContentVideo({
          ...input,
          jobKey: "outside-narration",
          narrationPath: outsideNarration,
        }),
      /CONTENT_VIDEO_SOURCE_OUTSIDE_WORKSPACE/,
    );

    process.stdout.write(`${JSON.stringify({
      acceptance: "PASS",
      scope: "authorized-local-narration",
      jobKey: receipt.jobKey,
      requestSha256: receipt.requestSha256,
      videoSha256: receipt.videoSha256,
      previewSha256: receipt.review.previewSha256,
      reviewHtmlSha256: receipt.review.htmlSha256,
      bytes: receipt.output.bytes,
      durationSeconds: receipt.output.durationSeconds,
      audio: receipt.output.audio,
      reviewState: receipt.review.state,
      changedNarrationConflict: "PASS",
      narrationPathIsolation: "PASS",
      published: false,
    })}\n`);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("fails closed when a saved offline review artifact is changed", () => {
  const root = mkdtempSync(path.join(tmpdir(), "hrb-content-video-tamper-"));
  try {
    const assets = path.join(root, "authorized-assets");
    mkdirSync(assets, { recursive: true });
    const image = path.join(assets, "product.png");
    createImage(image, "0xa21caf");
    const input = {
      workspaceRoot: root,
      jobKey: "tamper-check-001",
      executionMode: "SYNTHETIC",
      secondsPerScene: 1,
      scenes: [{ imagePath: image, caption: "إيصال المراجعة محمي" }],
    };
    const receipt = renderLocalContentVideo(input);
    writeFileSync(path.join(root, receipt.review.htmlRelativePath), "tampered", "utf8");
    assert.throws(() => renderLocalContentVideo(input), /CONTENT_VIDEO_RECEIPT_CORRUPT/);
  } finally {
    rmSync(root, { recursive: true, force: true });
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
