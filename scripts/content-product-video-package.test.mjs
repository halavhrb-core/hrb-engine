import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import {
  buildLocalProductVideoPackage,
  materializeReviewedLocalProductVideoExport,
  prepareReviewedLocalProductVideoExport,
  recordLocalProductVideoReviewDecision,
} from "../server/services/contentProductVideoPackage.ts";
import {
  buildServerLocalExportReviewPayload,
  toServerLocalExportReviewReceipt,
} from "../shared/content-local-export-review.ts";

function createImage(outputPath, color) {
  execFileSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
    `color=c=${color}:s=720x1280:d=0.04`, "-frames:v", "1", "-threads", "1", outputPath,
  ], { stdio: ["ignore", "pipe", "pipe"] });
}

function createNarration(outputPath) {
  execFileSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
    "sine=frequency=440:sample_rate=48000:duration=2", "-c:a", "pcm_s16le", outputPath,
  ], { stdio: ["ignore", "pipe", "pipe"] });
}

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), "hrb-product-video-package-"));
  const assets = path.join(root, "authorized-assets");
  mkdirSync(assets, { recursive: true });
  const front = path.join(assets, "front.png");
  const detail = path.join(assets, "detail.png");
  createImage(front, "0xbe185d");
  createImage(detail, "0x1e3a8a");
  return {
    root,
    input: {
      workspaceRoot: root,
      jobKey: "synthetic-product-package-001",
      executionMode: "SYNTHETIC",
      productRef: "synthetic-product-001",
      productNameAr: "منتج تجريبي موثوق",
      keyBenefitAr: "عرض واضح يساعد العميل على فهم المنتج",
      callToActionAr: "راجع التفاصيل قبل الطلب",
      secondsPerScene: 1,
      images: [
        { imagePath: front, role: "FRONT", permissionEvidenceRef: "synthetic-permission-front" },
        { imagePath: detail, role: "DETAIL", permissionEvidenceRef: "synthetic-permission-detail" },
      ],
    },
  };
}

test("turns authorized product data and images into Arabic script, storyboard and playable review bundle", () => {
  const { root, input } = fixture();
  try {
    const receipt = buildLocalProductVideoPackage(input);
    assert.equal(receipt.replayed, false);
    assert.equal(receipt.storyboard.sceneCount, 2);
    assert.equal(receipt.reviewState, "AWAITING_OWNER_REVIEW");
    assert.equal(receipt.exportState, "BLOCKED_OWNER_REVIEW");
    assert.equal(receipt.publishState, "NOT_PUBLISHED");
    assert.equal(receipt.video.truth.stages.simulation.verified, true);
    assert.equal(receipt.video.truth.stages.published.verified, false);
    assert.ok(readFileSync(path.join(root, receipt.video.output.relativePath)).length > 1_000);
    assert.match(readFileSync(path.join(root, receipt.script.relativePath), "utf8"), /اسم المنتج: منتج تجريبي موثوق/);
    const storyboard = JSON.parse(readFileSync(path.join(root, receipt.storyboard.relativePath), "utf8"));
    assert.deepEqual(storyboard.scenes.map(scene => scene.role), ["FRONT", "DETAIL"]);
    assert.ok(storyboard.scenes.every(scene => /^[a-f0-9]{64}$/.test(scene.permissionEvidenceSha256)));
    assert.ok(storyboard.scenes.every(scene => !Object.hasOwn(scene, "permissionEvidenceRef")));
    assert.match(readFileSync(path.join(root, receipt.captions.relativePath), "utf8"), /^WEBVTT[\s\S]*00:00:00\.000 --> 00:00:01\.000[\s\S]*منتج تجريبي موثوق/);
    const rights = JSON.parse(readFileSync(path.join(root, receipt.rightsManifest.relativePath), "utf8"));
    assert.equal(rights.usageScope, "LOCAL_OWNER_REVIEW_ONLY");
    assert.equal(rights.sources.length, 2);
    assert.ok(rights.sources.every(source => /^[a-f0-9]{64}$/.test(source.permissionEvidenceSha256)));
    assert.ok(rights.sources.every(source => !Object.hasOwn(source, "permissionEvidenceRef")));

    const replay = buildLocalProductVideoPackage(input);
    assert.equal(replay.replayed, true);
    assert.equal(replay.video.videoSha256, receipt.video.videoSha256);
    assert.throws(() => buildLocalProductVideoPackage({ ...input, callToActionAr: "اطلب بعد المراجعة" }), /IDEMPOTENCY_CONFLICT/);

    process.stdout.write(`${JSON.stringify({
      acceptance: "PASS",
      scope: "synthetic-local-product-package",
      requestSha256: receipt.requestSha256,
      videoSha256: receipt.video.videoSha256,
      scriptSha256: receipt.script.sha256,
      storyboardSha256: receipt.storyboard.sha256,
      captionsSha256: receipt.captions.sha256,
      rightsManifestSha256: receipt.rightsManifest.sha256,
      rightsSourceCount: receipt.rightsManifest.sourceCount,
      bytes: receipt.video.output.bytes,
      durationSeconds: receipt.video.output.durationSeconds,
      sceneCount: receipt.storyboard.sceneCount,
      reviewState: receipt.reviewState,
      exportState: receipt.exportState,
      published: false,
    })}\n`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("requires an exact local review receipt before producing a replay-safe manual export manifest", () => {
  const { root, input } = fixture();
  try {
    const receipt = buildLocalProductVideoPackage({ ...input, jobKey: "synthetic-reviewed-export-001" });
    const reviewPath = path.join(root, "authorized-assets", "review-receipt.json");
    writeFileSync(reviewPath, JSON.stringify({
      schema: "HRB_LOCAL_PRODUCT_VIDEO_REVIEW_V1",
      jobKey: "synthetic-reviewed-export-001",
      videoSha256: receipt.video.videoSha256,
      decision: "APPROVE_LOCAL_EXPORT",
      reviewMode: "SYNTHETIC_LOCAL",
      evidenceRef: "synthetic-owner-review-001",
      reviewedAt: "2026-10-26T02:00:00.000Z",
    }, null, 2));
    const manifest = prepareReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey: "synthetic-reviewed-export-001",
      reviewReceiptPath: reviewPath,
    });
    assert.equal(manifest.exportState, "READY_FOR_MANUAL_LOCAL_EXPORT");
    assert.equal(manifest.publishState, "NOT_PUBLISHED");
    assert.equal(manifest.truth.stages.simulation.verified, true);
    assert.equal(manifest.truth.stages.published.verified, false);
    assert.equal(manifest.files.length, 9);
    assert.equal(prepareReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey: "synthetic-reviewed-export-001",
      reviewReceiptPath: reviewPath,
    }).replayed, true);
    const changed = JSON.parse(readFileSync(reviewPath, "utf8"));
    changed.evidenceRef = "synthetic-owner-review-002";
    writeFileSync(reviewPath, JSON.stringify(changed, null, 2));
    assert.throws(() => prepareReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey: "synthetic-reviewed-export-001",
      reviewReceiptPath: reviewPath,
    }), /EXPORT_REVIEW_CONFLICT/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("fails closed on missing image permission, duplicate images, non-Arabic copy and outside review evidence", () => {
  const { root, input } = fixture();
  const outside = mkdtempSync(path.join(tmpdir(), "hrb-product-video-outside-"));
  try {
    assert.throws(() => buildLocalProductVideoPackage({
      ...input,
      jobKey: "missing-permission",
      images: input.images.map((image, index) => index ? image : { ...image, permissionEvidenceRef: "" }),
    }), /PERMISSION_REF_INVALID/);
    assert.throws(() => buildLocalProductVideoPackage({
      ...input,
      jobKey: "duplicate-image",
      images: [input.images[0], { ...input.images[0], role: "DETAIL", permissionEvidenceRef: "synthetic-second" }],
    }), /IMAGE_DUPLICATE/);
    assert.throws(() => buildLocalProductVideoPackage({
      ...input,
      jobKey: "non-arabic",
      productNameAr: "Product only",
    }), /NAME_AR_INVALID/);
    const receipt = buildLocalProductVideoPackage({ ...input, jobKey: "outside-review" });
    const outsideReview = path.join(outside, "review.json");
    writeFileSync(outsideReview, JSON.stringify({
      schema: "HRB_LOCAL_PRODUCT_VIDEO_REVIEW_V1",
      jobKey: "outside-review",
      videoSha256: receipt.video.videoSha256,
      decision: "APPROVE_LOCAL_EXPORT",
      reviewMode: "SYNTHETIC_LOCAL",
      evidenceRef: "synthetic-outside",
      reviewedAt: "2026-10-26T02:00:00.000Z",
    }));
    assert.throws(() => prepareReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey: "outside-review",
      reviewReceiptPath: outsideReview,
    }), /OWNER_REVIEW_OUTSIDE_WORKSPACE/);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("detects script tampering before review export", () => {
  const { root, input } = fixture();
  try {
    const receipt = buildLocalProductVideoPackage({ ...input, jobKey: "tampered-product-package" });
    writeFileSync(path.join(root, receipt.script.relativePath), "tampered", "utf8");
    assert.throws(() => buildLocalProductVideoPackage({ ...input, jobKey: "tampered-product-package" }), /ARTIFACT_CORRUPT/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("binds authorized local narration and its permission evidence to rights and export artifacts", () => {
  const { root, input } = fixture();
  try {
    const narrationPath = path.join(root, "authorized-assets", "narration.wav");
    createNarration(narrationPath);
    const authorizedInput = {
      ...input,
      jobKey: "authorized-narrated-product-001",
      executionMode: "AUTHORIZED_LOCAL",
      narrationPath,
      narrationPermissionEvidenceRef: "owner-audio-consent-001",
    };
    const receipt = buildLocalProductVideoPackage(authorizedInput);
    assert.equal(receipt.video.output.audio.source, "authorized-local");
    assert.equal(receipt.rightsManifest.sourceCount, 3);
    const rights = JSON.parse(readFileSync(path.join(root, receipt.rightsManifest.relativePath), "utf8"));
    const narration = rights.sources.find(source => source.assetType === "NARRATION");
    assert.ok(narration);
    assert.equal(narration.sourceRelativePath, "authorized-assets/narration.wav");
    assert.match(narration.sourceSha256, /^[a-f0-9]{64}$/);
    assert.match(narration.permissionEvidenceSha256, /^[a-f0-9]{64}$/);
    assert.equal(Object.hasOwn(narration, "permissionEvidenceRef"), false);
    assert.equal(buildLocalProductVideoPackage(authorizedInput).replayed, true);
    assert.throws(() => buildLocalProductVideoPackage({
      ...authorizedInput,
      narrationPermissionEvidenceRef: "owner-audio-consent-002",
    }), /IDEMPOTENCY_CONFLICT/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("requires narration permission symmetry and matching review mode", () => {
  const { root, input } = fixture();
  try {
    const narrationPath = path.join(root, "authorized-assets", "narration.wav");
    createNarration(narrationPath);
    assert.throws(() => buildLocalProductVideoPackage({
      ...input,
      jobKey: "narration-without-permission",
      narrationPath,
    }), /NARRATION_PERMISSION_REQUIRED/);
    assert.throws(() => buildLocalProductVideoPackage({
      ...input,
      jobKey: "permission-without-narration",
      narrationPermissionEvidenceRef: "orphan-permission",
    }), /NARRATION_PERMISSION_REQUIRED/);

    const receipt = buildLocalProductVideoPackage({
      ...input,
      jobKey: "authorized-review-mode-match",
      executionMode: "AUTHORIZED_LOCAL",
      narrationPath,
      narrationPermissionEvidenceRef: "owner-audio-consent-003",
    });
    const reviewPath = path.join(root, "authorized-assets", "wrong-mode-review.json");
    writeFileSync(reviewPath, JSON.stringify({
      schema: "HRB_LOCAL_PRODUCT_VIDEO_REVIEW_V1",
      jobKey: "authorized-review-mode-match",
      videoSha256: receipt.video.videoSha256,
      decision: "APPROVE_LOCAL_EXPORT",
      reviewMode: "SYNTHETIC_LOCAL",
      evidenceRef: "owner-review-003",
      reviewedAt: "2026-10-26T03:00:00.000Z",
    }));
    assert.throws(() => prepareReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey: "authorized-review-mode-match",
      reviewReceiptPath: reviewPath,
    }), /OWNER_REVIEW_INVALID/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("detects captions and rights-manifest tampering before review export", () => {
  for (const artifact of ["captions", "rightsManifest"]) {
    const { root, input } = fixture();
    try {
      const receipt = buildLocalProductVideoPackage({ ...input, jobKey: `tampered-${artifact}` });
      writeFileSync(path.join(root, receipt[artifact].relativePath), "tampered", "utf8");
      assert.throws(() => buildLocalProductVideoPackage({ ...input, jobKey: `tampered-${artifact}` }), /ARTIFACT_CORRUPT/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test("records a hashed replay-safe local approval decision and exports only the exact reviewed package", () => {
  const { root, input } = fixture();
  try {
    const packageReceipt = buildLocalProductVideoPackage({ ...input, jobKey: "local-review-approved" });
    const reviewInput = {
      workspaceRoot: root,
      jobKey: "local-review-approved",
      decision: "APPROVE_LOCAL_EXPORT",
      reasonCode: "CONTENT_RIGHTS_VERIFIED",
      reviewMode: "SYNTHETIC_LOCAL",
      evidenceRef: "local-review-evidence-001",
      reviewedAt: "2026-10-26T04:00:00.000Z",
    };
    const review = recordLocalProductVideoReviewDecision(reviewInput);
    assert.equal(review.replayed, false);
    assert.equal(review.packageRequestSha256, packageReceipt.requestSha256);
    assert.equal(review.videoSha256, packageReceipt.video.videoSha256);
    assert.equal(review.authenticated, false);
    assert.equal(review.connectionState, "DISCONNECTED_LOCAL_REVIEW");
    assert.equal(review.exportState, "READY_FOR_MANUAL_LOCAL_EXPORT");
    assert.equal(review.publishState, "NOT_PUBLISHED");
    assert.match(review.evidenceRefSha256, /^[a-f0-9]{64}$/);
    const reviewPath = path.join(root, "artifacts", "content-video", "local-review-approved", "local-review-decision.json");
    assert.doesNotMatch(readFileSync(reviewPath, "utf8"), /local-review-evidence-001/);
    assert.equal(recordLocalProductVideoReviewDecision(reviewInput).replayed, true);
    const manifest = prepareReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey: "local-review-approved",
      reviewReceiptPath: reviewPath,
    });
    assert.equal(manifest.exportState, "READY_FOR_MANUAL_LOCAL_EXPORT");
    assert.equal(manifest.publishState, "NOT_PUBLISHED");
    assert.equal(manifest.reviewReceipt.mode, "SYNTHETIC_LOCAL");
    assert.equal(manifest.reviewReceipt.authenticated, false);
    assert.equal(Object.hasOwn(manifest.reviewReceipt, "serverReceipt"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("keeps requested changes and rejection terminally blocked from export with fixed next actions", () => {
  for (const [suffix, decision, reasonCode, exportState, nextAction] of [
    ["changes", "REQUEST_CHANGES", "COPY_CHANGE_REQUIRED", "BLOCKED_CHANGES_REQUIRED", "REVISE_PACKAGE"],
    ["rejected", "REJECT", "RIGHTS_NOT_AUTHORIZED", "BLOCKED_REJECTED", "START_NEW_AUTHORIZED_PACKAGE"],
  ]) {
    const { root, input } = fixture();
    try {
      const jobKey = `local-review-${suffix}`;
      buildLocalProductVideoPackage({ ...input, jobKey });
      const review = recordLocalProductVideoReviewDecision({
        workspaceRoot: root,
        jobKey,
        decision,
        reasonCode,
        reviewMode: "SYNTHETIC_LOCAL",
        evidenceRef: `local-review-${suffix}-evidence`,
        reviewedAt: "2026-10-26T04:10:00.000Z",
      });
      assert.equal(review.exportState, exportState);
      assert.equal(review.nextAction, nextAction);
      assert.equal(review.publishState, "NOT_PUBLISHED");
      const reviewPath = path.join(root, "artifacts", "content-video", jobKey, "local-review-decision.json");
      assert.throws(() => prepareReviewedLocalProductVideoExport({
        workspaceRoot: root,
        jobKey,
        reviewReceiptPath: reviewPath,
      }), /OWNER_REVIEW_BLOCKS_EXPORT/);
      assert.throws(() => recordLocalProductVideoReviewDecision({
        workspaceRoot: root,
        jobKey,
        decision: "APPROVE_LOCAL_EXPORT",
        reasonCode: "CONTENT_RIGHTS_VERIFIED",
        reviewMode: "SYNTHETIC_LOCAL",
        evidenceRef: `local-review-${suffix}-evidence`,
        reviewedAt: "2026-10-26T04:10:00.000Z",
      }), /REVIEW_DECISION_CONFLICT/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test("rejects mismatched review reason, execution mode and tampered saved decision", () => {
  const { root, input } = fixture();
  try {
    buildLocalProductVideoPackage({ ...input, jobKey: "local-review-invalid" });
    const base = {
      workspaceRoot: root,
      jobKey: "local-review-invalid",
      decision: "APPROVE_LOCAL_EXPORT",
      reasonCode: "CONTENT_RIGHTS_VERIFIED",
      reviewMode: "SYNTHETIC_LOCAL",
      evidenceRef: "local-review-invalid-evidence",
      reviewedAt: "2026-10-26T04:20:00.000Z",
    };
    assert.throws(() => recordLocalProductVideoReviewDecision({
      ...base,
      reasonCode: "COPY_CHANGE_REQUIRED",
    }), /REVIEW_REASON_INVALID/);
    assert.throws(() => recordLocalProductVideoReviewDecision({
      ...base,
      reviewMode: "AUTHORIZED_LOCAL",
    }), /REVIEW_MODE_MISMATCH/);
    recordLocalProductVideoReviewDecision(base);
    const reviewPath = path.join(root, "artifacts", "content-video", "local-review-invalid", "local-review-decision.json");
    const tampered = JSON.parse(readFileSync(reviewPath, "utf8"));
    tampered.videoSha256 = "0".repeat(64);
    writeFileSync(reviewPath, JSON.stringify(tampered, null, 2));
    assert.throws(() => recordLocalProductVideoReviewDecision(base), /REVIEW_DECISION_CONFLICT/);
    assert.throws(() => prepareReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey: "local-review-invalid",
      reviewReceiptPath: reviewPath,
    }), /OWNER_REVIEW_INVALID/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("atomically materializes the exact approved files into a playable local export bundle", () => {
  const { root, input } = fixture();
  try {
    const jobKey = "materialized-local-export";
    buildLocalProductVideoPackage({ ...input, jobKey });
    recordLocalProductVideoReviewDecision({
      workspaceRoot: root,
      jobKey,
      decision: "APPROVE_LOCAL_EXPORT",
      reasonCode: "CONTENT_RIGHTS_VERIFIED",
      reviewMode: "SYNTHETIC_LOCAL",
      evidenceRef: "materialized-export-evidence",
      reviewedAt: "2026-10-26T05:00:00.000Z",
    });
    const reviewReceiptPath = path.join(root, "artifacts", "content-video", jobKey, "local-review-decision.json");
    const receipt = materializeReviewedLocalProductVideoExport({ workspaceRoot: root, jobKey, reviewReceiptPath });
    assert.equal(receipt.replayed, false);
    assert.equal(receipt.files.length, 7);
    assert.equal(receipt.exportState, "MATERIALIZED_LOCAL_EXPORT");
    assert.equal(receipt.publishState, "NOT_PUBLISHED");
    assert.equal(receipt.authenticated, false);
    assert.equal(Object.hasOwn(receipt, "serverReviewReceiptSha256"), false);
    assert.equal(new Set(receipt.files.map(file => file.fileName)).size, 7);
    assert.ok(receipt.files.every(file => file.bytes > 0 && /^[a-f0-9]{64}$/.test(file.sha256)));
    const bundleDirectory = path.join(root, receipt.directoryRelativePath);
    assert.deepEqual(readdirSync(bundleDirectory).sort(), [
      "captions-ar.vtt",
      "export-bundle-receipt.json",
      "export-index.json",
      "preview.jpg",
      "review.html",
      "rights-manifest.json",
      "script-ar.txt",
      "storyboard.json",
      "video.mp4",
    ]);
    const indexText = readFileSync(path.join(bundleDirectory, "export-index.json"), "utf8");
    assert.doesNotMatch(indexText, /materialized-export-evidence|evidenceRef/);
    const probe = JSON.parse(execFileSync("ffprobe", [
      "-v", "error", "-show_entries", "format=duration", "-of", "json", path.join(bundleDirectory, "video.mp4"),
    ], { encoding: "utf8" }));
    assert.ok(Number(probe.format.duration) > 0);
    assert.equal(materializeReviewedLocalProductVideoExport({ workspaceRoot: root, jobKey, reviewReceiptPath }).replayed, true);
    process.stdout.write(`${JSON.stringify({
      acceptance: "PASS",
      scope: "materialized-local-export-bundle",
      jobKey,
      fileCount: receipt.files.length,
      videoSha256: receipt.videoSha256,
      indexSha256: receipt.index.sha256,
      reviewReceiptSha256: receipt.reviewReceiptSha256,
      durationSeconds: Number(probe.format.duration),
      replay: "PASS",
      published: false,
    })}\n`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("detects a changed copied export file before replay", () => {
  const { root, input } = fixture();
  try {
    const jobKey = "tampered-local-export";
    buildLocalProductVideoPackage({ ...input, jobKey });
    recordLocalProductVideoReviewDecision({
      workspaceRoot: root,
      jobKey,
      decision: "APPROVE_LOCAL_EXPORT",
      reasonCode: "CONTENT_RIGHTS_VERIFIED",
      reviewMode: "SYNTHETIC_LOCAL",
      evidenceRef: "tampered-export-evidence",
      reviewedAt: "2026-10-26T05:10:00.000Z",
    });
    const reviewReceiptPath = path.join(root, "artifacts", "content-video", jobKey, "local-review-decision.json");
    const receipt = materializeReviewedLocalProductVideoExport({ workspaceRoot: root, jobKey, reviewReceiptPath });
    writeFileSync(path.join(root, receipt.directoryRelativePath, "captions-ar.vtt"), "tampered", "utf8");
    assert.throws(() => materializeReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey,
      reviewReceiptPath,
    }), /EXPORT_BUNDLE_CORRUPT/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("refuses a pre-existing partial export directory instead of overwriting it", () => {
  const { root, input } = fixture();
  try {
    const jobKey = "partial-local-export";
    buildLocalProductVideoPackage({ ...input, jobKey });
    recordLocalProductVideoReviewDecision({
      workspaceRoot: root,
      jobKey,
      decision: "APPROVE_LOCAL_EXPORT",
      reasonCode: "CONTENT_RIGHTS_VERIFIED",
      reviewMode: "SYNTHETIC_LOCAL",
      evidenceRef: "partial-export-evidence",
      reviewedAt: "2026-10-26T05:20:00.000Z",
    });
    const reviewReceiptPath = path.join(root, "artifacts", "content-video", jobKey, "local-review-decision.json");
    mkdirSync(path.join(root, "artifacts", "content-video", jobKey, "manual-export"));
    assert.throws(() => materializeReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey,
      reviewReceiptPath,
    }), /EXPORT_BUNDLE_PARTIAL/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});


test("requires and consumes the exact server-recorded owner receipt for authorized local export", () => {
  const { root, input } = fixture();
  try {
    const jobKey = "authorized-server-reviewed-export";
    const packageReceipt = buildLocalProductVideoPackage({
      ...input,
      jobKey,
      executionMode: "AUTHORIZED_LOCAL",
    });
    recordLocalProductVideoReviewDecision({
      workspaceRoot: root,
      jobKey,
      decision: "APPROVE_LOCAL_EXPORT",
      reasonCode: "CONTENT_RIGHTS_VERIFIED",
      reviewMode: "AUTHORIZED_LOCAL",
      evidenceRef: "authorized-owner-local-review",
      reviewedAt: "2026-10-26T10:30:00.000Z",
    });
    const localReviewPath = path.join(
      root, "artifacts", "content-video", jobKey, "local-review-decision.json",
    );
    assert.throws(() => prepareReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey,
      reviewReceiptPath: localReviewPath,
    }), /SERVER_REVIEW_REQUIRED/);

    const localReviewSha256 = createHash("sha256")
      .update(readFileSync(localReviewPath))
      .digest("hex");
    const serverPayload = buildServerLocalExportReviewPayload({
      actorId: "705",
      packageRequestSha256: packageReceipt.requestSha256,
      videoSha256: packageReceipt.video.videoSha256,
      localReviewReceiptSha256: localReviewSha256,
      decision: "APPROVE_LOCAL_EXPORT",
      reasonCode: "CONTENT_RIGHTS_VERIFIED",
    });
    const serverReceipt = toServerLocalExportReviewReceipt(
      serverPayload, 77, "2026-10-26T10:31:00.000Z", false,
    );
    const serverReceiptPath = path.join(
      root, "artifacts", "content-video", jobKey, "server-review-receipt.json",
    );
    writeFileSync(serverReceiptPath, JSON.stringify(serverReceipt, null, 2) + "\n");

    const manifest = prepareReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey,
      reviewReceiptPath: localReviewPath,
      serverReviewReceiptPath: serverReceiptPath,
    });
    assert.equal(manifest.reviewReceipt.authenticated, true);
    assert.equal(manifest.reviewReceipt.serverReceipt.eventId, "77");
    assert.match(manifest.reviewReceipt.serverReceipt.sha256, /^[a-f0-9]{64}$/);
    assert.equal(manifest.publishState, "NOT_PUBLISHED");

    const bundle = materializeReviewedLocalProductVideoExport({
      workspaceRoot: root,
      jobKey,
      reviewReceiptPath: localReviewPath,
      serverReviewReceiptPath: serverReceiptPath,
    });
    assert.equal(bundle.authenticated, true);
    assert.equal(
      bundle.serverReviewReceiptSha256,
      manifest.reviewReceipt.serverReceipt.sha256,
    );
    assert.equal(bundle.publishState, "NOT_PUBLISHED");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("fails closed on a changed local receipt hash or blocked server decision", () => {
  for (const scenario of ["hash-mismatch", "changes-requested"]) {
    const { root, input } = fixture();
    try {
      const jobKey = `authorized-server-${scenario}`;
      const packageReceipt = buildLocalProductVideoPackage({
        ...input,
        jobKey,
        executionMode: "AUTHORIZED_LOCAL",
      });
      recordLocalProductVideoReviewDecision({
        workspaceRoot: root,
        jobKey,
        decision: "APPROVE_LOCAL_EXPORT",
        reasonCode: "CONTENT_RIGHTS_VERIFIED",
        reviewMode: "AUTHORIZED_LOCAL",
        evidenceRef: `authorized-${scenario}`,
        reviewedAt: "2026-10-26T10:40:00.000Z",
      });
      const localReviewPath = path.join(
        root, "artifacts", "content-video", jobKey, "local-review-decision.json",
      );
      const localHash = createHash("sha256")
        .update(readFileSync(localReviewPath))
        .digest("hex");
      const blocked = scenario === "changes-requested";
      const payload = buildServerLocalExportReviewPayload({
        actorId: "705",
        packageRequestSha256: packageReceipt.requestSha256,
        videoSha256: packageReceipt.video.videoSha256,
        localReviewReceiptSha256: blocked ? localHash : "f".repeat(64),
        decision: blocked ? "REQUEST_CHANGES" : "APPROVE_LOCAL_EXPORT",
        reasonCode: blocked ? "COPY_CHANGE_REQUIRED" : "CONTENT_RIGHTS_VERIFIED",
      });
      const serverReceiptPath = path.join(
        root, "artifacts", "content-video", jobKey, "server-review-receipt.json",
      );
      writeFileSync(serverReceiptPath, JSON.stringify(
        toServerLocalExportReviewReceipt(payload, 78, "2026-10-26T10:41:00.000Z", false),
        null,
        2,
      ) + "\n");
      assert.throws(() => prepareReviewedLocalProductVideoExport({
        workspaceRoot: root,
        jobKey,
        reviewReceiptPath: localReviewPath,
        serverReviewReceiptPath: serverReceiptPath,
      }), /SERVER_REVIEW_INVALID/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test("package service has no network, provider, publication or shell execution path", () => {
  const source = readFileSync(new URL("../server/services/contentProductVideoPackage.ts", import.meta.url), "utf8");
  assert.doesNotMatch(source, /fetch\(|axios|https?:\/\/|publish\w*\(|exec(?:File|Sync)?\(|spawn\(/i);
  assert.match(source, /READY_FOR_MANUAL_LOCAL_EXPORT/);
  assert.match(source, /NOT_PUBLISHED/);
});

