import { createHash, randomUUID } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { buildExecutionTruth } from "../../shared/execution-truth.ts";
import { renderLocalContentVideo, type ContentVideoReceipt } from "./contentVideoRenderer.ts";
import {
  assertLocalProductVideoReviewDecision,
  type LocalProductVideoReviewDecision,
  type LocalProductVideoReviewReason,
  type ServerLocalExportReviewReceipt,
} from "../../shared/content-local-export-review.ts";
export type { LocalProductVideoReviewDecision, LocalProductVideoReviewReason } from "../../shared/content-local-export-review.ts";

const SAFE_REF = /^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,127}$/;
const JOB_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const ARABIC = /[\u0600-\u06ff]/;
export type ProductImageRole = "FRONT" | "DETAIL" | "USE" | "PACKAGING" | "OTHER";

export type AuthorizedProductImage = {
  imagePath: string;
  role: ProductImageRole;
  permissionEvidenceRef: string;
};

export type LocalProductVideoPackageInput = {
  workspaceRoot: string;
  jobKey: string;
  executionMode: "SYNTHETIC" | "AUTHORIZED_LOCAL";
  productRef: string;
  productNameAr: string;
  keyBenefitAr: string;
  callToActionAr: string;
  images: AuthorizedProductImage[];
  secondsPerScene?: number;
  narrationPath?: string;
  narrationPermissionEvidenceRef?: string;
  ffmpegPath?: string;
  ffprobePath?: string;
};

export type LocalProductVideoPackageReceipt = {
  receiptVersion: 2;
  kind: "HRB_LOCAL_PRODUCT_VIDEO_PACKAGE";
  jobKey: string;
  productRef: string;
  requestSha256: string;
  replayed: boolean;
  executionMode: "SYNTHETIC" | "AUTHORIZED_LOCAL";
  video: Pick<ContentVideoReceipt, "requestSha256" | "videoSha256" | "output" | "review" | "truth">;
  script: { relativePath: string; sha256: string };
  storyboard: { relativePath: string; sha256: string; sceneCount: number };
  captions: { relativePath: string; sha256: string; format: "text/vtt"; language: "ar" };
  rightsManifest: {
    relativePath: string;
    sha256: string;
    usageScope: "LOCAL_OWNER_REVIEW_ONLY";
    sourceCount: number;
  };
  sources: Array<{
    relativePath: string;
    sha256: string;
    role: ProductImageRole;
    permissionEvidenceSha256: string;
  }>;
  reviewState: "AWAITING_OWNER_REVIEW";
  exportState: "BLOCKED_OWNER_REVIEW";
  publishState: "NOT_PUBLISHED";
};

export type LocalProductVideoReviewReceipt = {
  schema: "HRB_LOCAL_PRODUCT_VIDEO_REVIEW_V1";
  jobKey: string;
  videoSha256: string;
  decision: "APPROVE_LOCAL_EXPORT";
  reviewMode: "SYNTHETIC_LOCAL" | "AUTHORIZED_LOCAL";
  evidenceRef: string;
  reviewedAt: string;
};

export type LocalProductVideoReviewDecisionReceipt = {
  schema: "HRB_LOCAL_PRODUCT_VIDEO_REVIEW_V2";
  jobKey: string;
  packageRequestSha256: string;
  videoSha256: string;
  decision: LocalProductVideoReviewDecision;
  reasonCode: LocalProductVideoReviewReason;
  reviewMode: "SYNTHETIC_LOCAL" | "AUTHORIZED_LOCAL";
  evidenceRefSha256: string;
  reviewedAt: string;
  authenticated: false;
  connectionState: "DISCONNECTED_LOCAL_REVIEW";
  reviewState: "APPROVED_LOCAL_EXPORT" | "CHANGES_REQUESTED" | "REJECTED";
  exportState:
    | "READY_FOR_MANUAL_LOCAL_EXPORT"
    | "BLOCKED_CHANGES_REQUIRED"
    | "BLOCKED_REJECTED";
  nextAction: "PREPARE_MANUAL_EXPORT" | "REVISE_PACKAGE" | "START_NEW_AUTHORIZED_PACKAGE";
  publishState: "NOT_PUBLISHED";
  replayed: boolean;
};

export type AnyLocalProductVideoReviewReceipt =
  | LocalProductVideoReviewReceipt
  | LocalProductVideoReviewDecisionReceipt;

export type LocalProductVideoExportManifest = {
  manifestVersion: 1;
  kind: "HRB_LOCAL_PRODUCT_VIDEO_EXPORT";
  jobKey: string;
  productRef: string;
  videoSha256: string;
  packageRequestSha256: string;
  reviewReceipt: {
    relativePath: string;
    sha256: string;
    mode: AnyLocalProductVideoReviewReceipt["reviewMode"];
    authenticated: boolean;
    serverReceipt?: {
      relativePath: string;
      sha256: string;
      eventId: string;
      actorBindingSha256: string;
      decisionBindingSha256: string;
      recordedAt: string;
    };
  };
  files: Array<{ relativePath: string; sha256: string }>;
  exportState: "READY_FOR_MANUAL_LOCAL_EXPORT";
  publishState: "NOT_PUBLISHED";
  replayed: boolean;
  truth: ReturnType<typeof buildExecutionTruth>;
};

export type LocalProductVideoExportBundleReceipt = {
  receiptVersion: 1;
  kind: "HRB_LOCAL_PRODUCT_VIDEO_EXPORT_BUNDLE";
  jobKey: string;
  productRef: string;
  packageRequestSha256: string;
  videoSha256: string;
  reviewReceiptSha256: string;
  authenticated: boolean;
  serverReviewReceiptSha256?: string;
  directoryRelativePath: string;
  index: { relativePath: string; sha256: string };
  files: Array<{
    fileName: string;
    sha256: string;
    bytes: number;
    mediaType: string;
  }>;
  exportState: "MATERIALIZED_LOCAL_EXPORT";
  publishState: "NOT_PUBLISHED";
  replayed: boolean;
};

function fail(code: string): never {
  throw new Error(code);
}

function sha256(value: Buffer | string): string {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function cleanRef(value: string, code: string): string {
  const clean = value.trim();
  if (!SAFE_REF.test(clean)) fail(`CONTENT_PRODUCT_${code}_INVALID`);
  return clean;
}

function cleanArabic(value: string, max: number, code: string): string {
  const clean = value.replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
  if (!clean || clean.length > max || !ARABIC.test(clean) || /[\u0000-\u001f]/.test(clean) || /https?:\/\/|www\./i.test(clean)) {
    fail(`CONTENT_PRODUCT_${code}_INVALID`);
  }
  return clean;
}

function resolveInsideFile(root: string, candidate: string, code: string): string {
  const rootReal = realpathSync(root);
  const candidateReal = realpathSync(candidate);
  const relative = path.relative(rootReal, candidateReal);
  if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) || !statSync(candidateReal).isFile()) {
    fail(`CONTENT_PRODUCT_${code}_OUTSIDE_WORKSPACE`);
  }
  return candidateReal;
}

function relative(root: string, target: string): string {
  return path.relative(root, target).split(path.sep).join("/");
}

function atomicWrite(target: string, content: string): void {
  const temporary = `${target}.${randomUUID()}.tmp`;
  writeFileSync(temporary, content, { encoding: "utf8", flag: "wx" });
  renameSync(temporary, target);
}

function readJson<T>(target: string, code: string): T {
  try {
    return JSON.parse(readFileSync(target, "utf8")) as T;
  } catch {
    fail(code);
  }
}

function vttTime(seconds: number): string {
  const wholeMilliseconds = Math.round(seconds * 1000);
  const milliseconds = wholeMilliseconds % 1000;
  const totalSeconds = Math.floor(wholeMilliseconds / 1000);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(milliseconds).padStart(3, "0")}`;
}

function verifyPackageArtifacts(root: string, receipt: LocalProductVideoPackageReceipt): void {
  if (
    receipt.receiptVersion !== 2 ||
    !JOB_KEY.test(receipt.jobKey) ||
    receipt.captions?.format !== "text/vtt" ||
    receipt.captions?.language !== "ar" ||
    receipt.rightsManifest?.usageScope !== "LOCAL_OWNER_REVIEW_ONLY"
  ) fail("CONTENT_PRODUCT_PACKAGE_RECEIPT_CORRUPT");
  const scriptPath = path.join(root, receipt.script.relativePath);
  const storyboardPath = path.join(root, receipt.storyboard.relativePath);
  const captionsPath = path.join(root, receipt.captions.relativePath);
  const rightsManifestPath = path.join(root, receipt.rightsManifest.relativePath);
  const videoPath = path.join(root, receipt.video.output.relativePath);
  const previewPath = path.join(root, receipt.video.review.previewRelativePath);
  const reviewPath = path.join(root, receipt.video.review.htmlRelativePath);
  const rendererReceiptPath = path.join(root, "artifacts", "content-video", receipt.jobKey, "receipt.json");
  const rendererReceipt = readJson<ContentVideoReceipt>(rendererReceiptPath, "CONTENT_PRODUCT_RENDERER_RECEIPT_CORRUPT");
  if (
    rendererReceipt.requestSha256 !== receipt.video.requestSha256 ||
    rendererReceipt.videoSha256 !== receipt.video.videoSha256 ||
    rendererReceipt.output.relativePath !== receipt.video.output.relativePath ||
    rendererReceipt.review.htmlSha256 !== receipt.video.review.htmlSha256 ||
    sha256(readFileSync(resolveInsideFile(root, scriptPath, "SCRIPT"))) !== receipt.script.sha256 ||
    sha256(readFileSync(resolveInsideFile(root, storyboardPath, "STORYBOARD"))) !== receipt.storyboard.sha256 ||
    sha256(readFileSync(resolveInsideFile(root, captionsPath, "CAPTIONS"))) !== receipt.captions.sha256 ||
    sha256(readFileSync(resolveInsideFile(root, rightsManifestPath, "RIGHTS_MANIFEST"))) !== receipt.rightsManifest.sha256 ||
    sha256(readFileSync(resolveInsideFile(root, videoPath, "VIDEO"))) !== receipt.video.videoSha256 ||
    sha256(readFileSync(resolveInsideFile(root, previewPath, "PREVIEW"))) !== receipt.video.review.previewSha256 ||
    sha256(readFileSync(resolveInsideFile(root, reviewPath, "REVIEW"))) !== receipt.video.review.htmlSha256
  ) fail("CONTENT_PRODUCT_PACKAGE_ARTIFACT_CORRUPT");
}

export function buildLocalProductVideoPackage(input: LocalProductVideoPackageInput): LocalProductVideoPackageReceipt {
  const root = realpathSync(input.workspaceRoot);
  const productRef = cleanRef(input.productRef, "REF");
  const productNameAr = cleanArabic(input.productNameAr, 60, "NAME_AR");
  const keyBenefitAr = cleanArabic(input.keyBenefitAr, 80, "BENEFIT_AR");
  const callToActionAr = cleanArabic(input.callToActionAr, 60, "CTA_AR");
  if (Boolean(input.narrationPath) !== Boolean(input.narrationPermissionEvidenceRef)) {
    fail("CONTENT_PRODUCT_NARRATION_PERMISSION_REQUIRED");
  }
  if (!Array.isArray(input.images) || input.images.length < 2 || input.images.length > 6) {
    fail("CONTENT_PRODUCT_IMAGE_COUNT_INVALID");
  }

  const normalized = input.images.map(image => {
    const imagePath = resolveInsideFile(root, image.imagePath, "IMAGE");
    return {
      imagePath,
      relativePath: relative(root, imagePath),
      sha256: sha256(readFileSync(imagePath)),
      role: image.role,
      permissionEvidenceSha256: sha256(cleanRef(image.permissionEvidenceRef, "PERMISSION_REF")),
    };
  });
  if (new Set(normalized.map(image => image.relativePath)).size !== normalized.length) {
    fail("CONTENT_PRODUCT_IMAGE_DUPLICATE");
  }

  const scenes = normalized.map((image, index) => ({
    imagePath: image.imagePath,
    caption: index === 0 ? `${productNameAr} — ${keyBenefitAr}` : index === normalized.length - 1 ? callToActionAr : keyBenefitAr,
  }));
  const secondsPerScene = input.secondsPerScene ?? 3;
  const narrationPermissionEvidenceSha256 = input.narrationPermissionEvidenceRef
    ? sha256(cleanRef(input.narrationPermissionEvidenceRef, "NARRATION_PERMISSION_REF"))
    : null;
  const video = renderLocalContentVideo({
    workspaceRoot: root,
    jobKey: input.jobKey,
    executionMode: input.executionMode,
    scenes,
    secondsPerScene,
    narrationPath: input.narrationPath,
    ffmpegPath: input.ffmpegPath,
    ffprobePath: input.ffprobePath,
  });

  const scriptText = [
    `اسم المنتج: ${productNameAr}`,
    `الفائدة الأساسية: ${keyBenefitAr}`,
    `الدعوة للإجراء: ${callToActionAr}`,
    "الحالة: مسودة محلية للمراجعة — غير منشورة",
  ].join("\n") + "\n";
  const storyboardValue = {
    schema: "HRB_LOCAL_PRODUCT_STORYBOARD_V1",
    productRef,
    direction: "RTL" as const,
    language: "ar" as const,
    scenes: normalized.map((image, index) => ({
      number: index + 1,
      role: image.role,
      sourceRelativePath: image.relativePath,
      sourceSha256: image.sha256,
      permissionEvidenceSha256: image.permissionEvidenceSha256,
      caption: scenes[index].caption,
    })),
  };
  const storyboardText = JSON.stringify(storyboardValue, null, 2) + "\n";
  const captionsText = [
    "WEBVTT",
    "",
    ...scenes.flatMap((scene, index) => [
      String(index + 1),
      `${vttTime(index * secondsPerScene)} --> ${vttTime((index + 1) * secondsPerScene)}`,
      scene.caption,
      "",
    ]),
  ].join("\n");
  const rightsManifestValue = {
    schema: "HRB_LOCAL_PRODUCT_RIGHTS_V1",
    productRef,
    usageScope: "LOCAL_OWNER_REVIEW_ONLY" as const,
    sources: [
      ...normalized.map(image => ({
        assetType: "IMAGE" as const,
        role: image.role,
        sourceRelativePath: image.relativePath,
        sourceSha256: image.sha256,
        permissionEvidenceSha256: image.permissionEvidenceSha256,
      })),
      ...(input.narrationPath && narrationPermissionEvidenceSha256
        ? [{
            assetType: "NARRATION" as const,
            sourceRelativePath: video.output.audio.sourceRelativePath!,
            sourceSha256: video.output.audio.sourceSha256!,
            permissionEvidenceSha256: narrationPermissionEvidenceSha256,
          }]
        : []),
    ],
  };
  const rightsManifestText = JSON.stringify(rightsManifestValue, null, 2) + "\n";
  const requestSha256 = sha256(canonicalJson({
    productRef,
    productNameAr,
    keyBenefitAr,
    callToActionAr,
    executionMode: input.executionMode,
    videoRequestSha256: video.requestSha256,
    storyboard: storyboardValue,
    captionsSha256: sha256(captionsText),
    rightsManifest: rightsManifestValue,
  }));

  const jobDirectory = path.join(root, "artifacts", "content-video", input.jobKey);
  mkdirSync(jobDirectory, { recursive: true });
  const scriptPath = path.join(jobDirectory, "script-ar.txt");
  const storyboardPath = path.join(jobDirectory, "storyboard.json");
  const captionsPath = path.join(jobDirectory, "captions-ar.vtt");
  const rightsManifestPath = path.join(jobDirectory, "rights-manifest.json");
  const packagePath = path.join(jobDirectory, "product-package.json");
  if (existsSync(packagePath)) {
    const receipt = readJson<LocalProductVideoPackageReceipt>(packagePath, "CONTENT_PRODUCT_PACKAGE_RECEIPT_CORRUPT");
    if (
      receipt.kind !== "HRB_LOCAL_PRODUCT_VIDEO_PACKAGE" ||
      receipt.receiptVersion !== 2 ||
      receipt.jobKey !== input.jobKey ||
      receipt.productRef !== productRef ||
      receipt.executionMode !== input.executionMode ||
      receipt.requestSha256 !== requestSha256
    ) {
      fail("CONTENT_PRODUCT_PACKAGE_IDEMPOTENCY_CONFLICT");
    }
    verifyPackageArtifacts(root, receipt);
    return { ...receipt, replayed: true };
  }

  atomicWrite(scriptPath, scriptText);
  atomicWrite(storyboardPath, storyboardText);
  atomicWrite(captionsPath, captionsText);
  atomicWrite(rightsManifestPath, rightsManifestText);
  const receipt: LocalProductVideoPackageReceipt = {
    receiptVersion: 2,
    kind: "HRB_LOCAL_PRODUCT_VIDEO_PACKAGE",
    jobKey: input.jobKey,
    productRef,
    requestSha256,
    replayed: false,
    executionMode: input.executionMode,
    video: {
      requestSha256: video.requestSha256,
      videoSha256: video.videoSha256,
      output: video.output,
      review: video.review,
      truth: video.truth,
    },
    script: { relativePath: relative(root, scriptPath), sha256: sha256(scriptText) },
    storyboard: { relativePath: relative(root, storyboardPath), sha256: sha256(storyboardText), sceneCount: normalized.length },
    captions: { relativePath: relative(root, captionsPath), sha256: sha256(captionsText), format: "text/vtt", language: "ar" },
    rightsManifest: {
      relativePath: relative(root, rightsManifestPath),
      sha256: sha256(rightsManifestText),
      usageScope: "LOCAL_OWNER_REVIEW_ONLY",
      sourceCount: rightsManifestValue.sources.length,
    },
    sources: normalized.map(image => ({
      relativePath: image.relativePath,
      sha256: image.sha256,
      role: image.role,
      permissionEvidenceSha256: image.permissionEvidenceSha256,
    })),
    reviewState: "AWAITING_OWNER_REVIEW",
    exportState: "BLOCKED_OWNER_REVIEW",
    publishState: "NOT_PUBLISHED",
  };
  atomicWrite(packagePath, JSON.stringify(receipt, null, 2) + "\n");
  return receipt;
}

export function recordLocalProductVideoReviewDecision(input: {
  workspaceRoot: string;
  jobKey: string;
  decision: LocalProductVideoReviewDecision;
  reasonCode: LocalProductVideoReviewReason;
  reviewMode: "SYNTHETIC_LOCAL" | "AUTHORIZED_LOCAL";
  evidenceRef: string;
  reviewedAt: string;
}): LocalProductVideoReviewDecisionReceipt {
  if (!JOB_KEY.test(input.jobKey)) fail("CONTENT_PRODUCT_JOB_KEY_INVALID");
  assertLocalProductVideoReviewDecision(input.decision, input.reasonCode);
  if (!["SYNTHETIC_LOCAL", "AUTHORIZED_LOCAL"].includes(input.reviewMode)) {
    fail("CONTENT_PRODUCT_REVIEW_MODE_INVALID");
  }
  const reviewedAt = input.reviewedAt.trim();
  if (!reviewedAt || !Number.isFinite(Date.parse(reviewedAt))) fail("CONTENT_PRODUCT_REVIEW_TIME_INVALID");
  const evidenceRefSha256 = sha256(cleanRef(input.evidenceRef, "REVIEW_EVIDENCE_REF"));
  const root = realpathSync(input.workspaceRoot);
  const jobDirectory = path.join(root, "artifacts", "content-video", input.jobKey);
  const packagePath = path.join(jobDirectory, "product-package.json");
  const packageReceipt = readJson<LocalProductVideoPackageReceipt>(packagePath, "CONTENT_PRODUCT_PACKAGE_RECEIPT_MISSING");
  if (
    packageReceipt.kind !== "HRB_LOCAL_PRODUCT_VIDEO_PACKAGE" ||
    packageReceipt.receiptVersion !== 2 ||
    packageReceipt.jobKey !== input.jobKey
  ) fail("CONTENT_PRODUCT_PACKAGE_RECEIPT_CORRUPT");
  verifyPackageArtifacts(root, packageReceipt);
  const expectedMode = packageReceipt.executionMode === "SYNTHETIC" ? "SYNTHETIC_LOCAL" : "AUTHORIZED_LOCAL";
  if (input.reviewMode !== expectedMode) fail("CONTENT_PRODUCT_REVIEW_MODE_MISMATCH");

  const outcome = input.decision === "APPROVE_LOCAL_EXPORT"
    ? {
        reviewState: "APPROVED_LOCAL_EXPORT" as const,
        exportState: "READY_FOR_MANUAL_LOCAL_EXPORT" as const,
        nextAction: "PREPARE_MANUAL_EXPORT" as const,
      }
    : input.decision === "REQUEST_CHANGES"
      ? {
          reviewState: "CHANGES_REQUESTED" as const,
          exportState: "BLOCKED_CHANGES_REQUIRED" as const,
          nextAction: "REVISE_PACKAGE" as const,
        }
      : {
          reviewState: "REJECTED" as const,
          exportState: "BLOCKED_REJECTED" as const,
          nextAction: "START_NEW_AUTHORIZED_PACKAGE" as const,
        };
  const stable = {
    schema: "HRB_LOCAL_PRODUCT_VIDEO_REVIEW_V2" as const,
    jobKey: input.jobKey,
    packageRequestSha256: packageReceipt.requestSha256,
    videoSha256: packageReceipt.video.videoSha256,
    decision: input.decision,
    reasonCode: input.reasonCode,
    reviewMode: input.reviewMode,
    evidenceRefSha256,
    reviewedAt,
    authenticated: false as const,
    connectionState: "DISCONNECTED_LOCAL_REVIEW" as const,
    ...outcome,
    publishState: "NOT_PUBLISHED" as const,
  };
  const reviewPath = path.join(jobDirectory, "local-review-decision.json");
  if (existsSync(reviewPath)) {
    const existing = readJson<LocalProductVideoReviewDecisionReceipt>(reviewPath, "CONTENT_PRODUCT_REVIEW_RECEIPT_CORRUPT");
    if (
      existing.schema !== "HRB_LOCAL_PRODUCT_VIDEO_REVIEW_V2" ||
      canonicalJson({ ...existing, replayed: false }) !== canonicalJson({ ...stable, replayed: false })
    ) fail("CONTENT_PRODUCT_REVIEW_DECISION_CONFLICT");
    return { ...existing, replayed: true };
  }
  const receipt: LocalProductVideoReviewDecisionReceipt = { ...stable, replayed: false };
  atomicWrite(reviewPath, JSON.stringify(receipt, null, 2) + "\n");
  return receipt;
}


function bindServerLocalExportReview(input: {
  root: string;
  packageReceipt: LocalProductVideoPackageReceipt;
  review: AnyLocalProductVideoReviewReceipt;
  reviewBytes: Buffer;
  serverReviewReceiptPath?: string;
}): {
  relativePath: string;
  sha256: string;
  receipt: ServerLocalExportReviewReceipt;
} | null {
  const expectedMode = input.packageReceipt.executionMode === "SYNTHETIC"
    ? "SYNTHETIC_LOCAL"
    : "AUTHORIZED_LOCAL";
  if (!input.serverReviewReceiptPath) {
    if (expectedMode === "AUTHORIZED_LOCAL") fail("CONTENT_PRODUCT_SERVER_REVIEW_REQUIRED");
    return null;
  }
  if (input.review.schema !== "HRB_LOCAL_PRODUCT_VIDEO_REVIEW_V2") {
    fail("CONTENT_PRODUCT_SERVER_REVIEW_LOCAL_RECEIPT_INVALID");
  }
  const serverPath = resolveInsideFile(input.root, input.serverReviewReceiptPath, "SERVER_REVIEW");
  const serverBytes = readFileSync(serverPath);
  const receipt = readJson<ServerLocalExportReviewReceipt>(
    serverPath,
    "CONTENT_PRODUCT_SERVER_REVIEW_INVALID",
  );
  if (
    receipt.schema !== "HRB_SERVER_LOCAL_EXPORT_REVIEW_RECEIPT_V1" ||
    !/^[1-9]\d*$/.test(receipt.eventId) ||
    !/^[a-f0-9]{64}$/.test(receipt.actorBindingSha256) ||
    !/^[a-f0-9]{64}$/.test(receipt.decisionBindingSha256) ||
    receipt.packageRequestSha256 !== input.packageReceipt.requestSha256 ||
    receipt.videoSha256 !== input.packageReceipt.video.videoSha256 ||
    receipt.localReviewReceiptSha256 !== sha256(input.reviewBytes) ||
    receipt.decision !== "APPROVE_LOCAL_EXPORT" ||
    receipt.reasonCode !== "CONTENT_RIGHTS_VERIFIED" ||
    receipt.authenticated !== true ||
    receipt.connectionState !== "SERVER_RECORDED_LOCAL_REVIEW" ||
    receipt.reviewState !== "APPROVED_LOCAL_EXPORT" ||
    receipt.exportState !== "READY_FOR_MANUAL_LOCAL_EXPORT" ||
    receipt.nextAction !== "PREPARE_MANUAL_EXPORT" ||
    receipt.publishState !== "NOT_PUBLISHED" ||
    !Number.isFinite(Date.parse(receipt.recordedAt)) ||
    Date.parse(receipt.recordedAt) < Date.parse(input.review.reviewedAt)
  ) {
    fail("CONTENT_PRODUCT_SERVER_REVIEW_INVALID");
  }
  return {
    relativePath: relative(input.root, serverPath),
    sha256: sha256(serverBytes),
    receipt,
  };
}

export function prepareReviewedLocalProductVideoExport(input: {
  workspaceRoot: string;
  jobKey: string;
  reviewReceiptPath: string;
  serverReviewReceiptPath?: string;
}): LocalProductVideoExportManifest {
  if (!JOB_KEY.test(input.jobKey)) fail("CONTENT_PRODUCT_JOB_KEY_INVALID");
  const root = realpathSync(input.workspaceRoot);
  const packagePath = path.join(root, "artifacts", "content-video", input.jobKey, "product-package.json");
  const packageReceipt = readJson<LocalProductVideoPackageReceipt>(packagePath, "CONTENT_PRODUCT_PACKAGE_RECEIPT_MISSING");
  if (
    packageReceipt.kind !== "HRB_LOCAL_PRODUCT_VIDEO_PACKAGE" ||
    packageReceipt.receiptVersion !== 2 ||
    packageReceipt.jobKey !== input.jobKey
  ) {
    fail("CONTENT_PRODUCT_PACKAGE_RECEIPT_CORRUPT");
  }
  verifyPackageArtifacts(root, packageReceipt);

  const reviewPath = resolveInsideFile(root, input.reviewReceiptPath, "OWNER_REVIEW");
  const reviewBytes = readFileSync(reviewPath);
  const review = readJson<AnyLocalProductVideoReviewReceipt>(reviewPath, "CONTENT_PRODUCT_OWNER_REVIEW_INVALID");
  const expectedMode = packageReceipt.executionMode === "SYNTHETIC" ? "SYNTHETIC_LOCAL" : "AUTHORIZED_LOCAL";
  if (review.schema === "HRB_LOCAL_PRODUCT_VIDEO_REVIEW_V1") {
    if (
      review.jobKey !== input.jobKey ||
      review.videoSha256 !== packageReceipt.video.videoSha256 ||
      review.decision !== "APPROVE_LOCAL_EXPORT" ||
      !["SYNTHETIC_LOCAL", "AUTHORIZED_LOCAL"].includes(review.reviewMode) ||
      review.reviewMode !== expectedMode ||
      !SAFE_REF.test(review.evidenceRef) ||
      !Number.isFinite(Date.parse(review.reviewedAt))
    ) fail("CONTENT_PRODUCT_OWNER_REVIEW_INVALID");
  } else if (review.schema === "HRB_LOCAL_PRODUCT_VIDEO_REVIEW_V2") {
    if (
      review.jobKey !== input.jobKey ||
      review.packageRequestSha256 !== packageReceipt.requestSha256 ||
      review.videoSha256 !== packageReceipt.video.videoSha256 ||
      review.reviewMode !== expectedMode ||
      !/^[a-f0-9]{64}$/.test(review.evidenceRefSha256) ||
      !Number.isFinite(Date.parse(review.reviewedAt)) ||
      review.authenticated !== false ||
      review.connectionState !== "DISCONNECTED_LOCAL_REVIEW" ||
      review.publishState !== "NOT_PUBLISHED"
    ) fail("CONTENT_PRODUCT_OWNER_REVIEW_INVALID");
    if (
      review.decision !== "APPROVE_LOCAL_EXPORT" ||
      review.reasonCode !== "CONTENT_RIGHTS_VERIFIED" ||
      review.reviewState !== "APPROVED_LOCAL_EXPORT" ||
      review.exportState !== "READY_FOR_MANUAL_LOCAL_EXPORT" ||
      review.nextAction !== "PREPARE_MANUAL_EXPORT"
    ) fail("CONTENT_PRODUCT_OWNER_REVIEW_BLOCKS_EXPORT");
  } else {
    fail("CONTENT_PRODUCT_OWNER_REVIEW_INVALID");
  }

  const serverReview = bindServerLocalExportReview({
    root,
    packageReceipt,
    review,
    reviewBytes,
    serverReviewReceiptPath: input.serverReviewReceiptPath,
  });

  const files = [
    { relativePath: packageReceipt.video.output.relativePath, sha256: packageReceipt.video.videoSha256 },
    { relativePath: packageReceipt.video.review.previewRelativePath, sha256: packageReceipt.video.review.previewSha256 },
    { relativePath: packageReceipt.video.review.htmlRelativePath, sha256: packageReceipt.video.review.htmlSha256 },
    packageReceipt.script,
    { relativePath: packageReceipt.storyboard.relativePath, sha256: packageReceipt.storyboard.sha256 },
    { relativePath: packageReceipt.captions.relativePath, sha256: packageReceipt.captions.sha256 },
    { relativePath: packageReceipt.rightsManifest.relativePath, sha256: packageReceipt.rightsManifest.sha256 },
    {
      relativePath: relative(root, path.join(root, "artifacts", "content-video", input.jobKey, "receipt.json")),
      sha256: sha256(readFileSync(path.join(root, "artifacts", "content-video", input.jobKey, "receipt.json"))),
    },
    { relativePath: relative(root, packagePath), sha256: sha256(readFileSync(packagePath)) },
  ];
  const manifestPath = path.join(root, "artifacts", "content-video", input.jobKey, "export-manifest.json");
  const stable = {
    manifestVersion: 1 as const,
    kind: "HRB_LOCAL_PRODUCT_VIDEO_EXPORT" as const,
    jobKey: input.jobKey,
    productRef: packageReceipt.productRef,
    videoSha256: packageReceipt.video.videoSha256,
    packageRequestSha256: packageReceipt.requestSha256,
    reviewReceipt: {
      relativePath: relative(root, reviewPath),
      sha256: sha256(reviewBytes),
      mode: review.reviewMode,
      authenticated: Boolean(serverReview),
      ...(serverReview ? {
        serverReceipt: {
          relativePath: serverReview.relativePath,
          sha256: serverReview.sha256,
          eventId: serverReview.receipt.eventId,
          actorBindingSha256: serverReview.receipt.actorBindingSha256,
          decisionBindingSha256: serverReview.receipt.decisionBindingSha256,
          recordedAt: serverReview.receipt.recordedAt,
        },
      } : {}),
    },
    files,
    exportState: "READY_FOR_MANUAL_LOCAL_EXPORT" as const,
    publishState: "NOT_PUBLISHED" as const,
    truth: buildExecutionTruth({
      commandRef: "LOCAL_PRODUCT_VIDEO_EXPORT_PACKAGE",
      attempted: true,
      receiptRef: `local-export:${input.jobKey}:${packageReceipt.video.videoSha256}`,
      simulation: review.reviewMode === "SYNTHETIC_LOCAL",
    }),
  };
  if (existsSync(manifestPath)) {
    const existing = readJson<LocalProductVideoExportManifest>(manifestPath, "CONTENT_PRODUCT_EXPORT_MANIFEST_CORRUPT");
    if (canonicalJson({ ...existing, replayed: false }) !== canonicalJson({ ...stable, replayed: false })) {
      fail("CONTENT_PRODUCT_EXPORT_REVIEW_CONFLICT");
    }
    return { ...existing, replayed: true };
  }
  const manifest: LocalProductVideoExportManifest = { ...stable, replayed: false };
  atomicWrite(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  return manifest;
}

export function materializeReviewedLocalProductVideoExport(input: {
  workspaceRoot: string;
  jobKey: string;
  reviewReceiptPath: string;
  serverReviewReceiptPath?: string;
}): LocalProductVideoExportBundleReceipt {
  if (!JOB_KEY.test(input.jobKey)) fail("CONTENT_PRODUCT_JOB_KEY_INVALID");
  const root = realpathSync(input.workspaceRoot);
  const exportManifest = prepareReviewedLocalProductVideoExport(input);
  const jobDirectory = path.join(root, "artifacts", "content-video", input.jobKey);
  const packagePath = path.join(jobDirectory, "product-package.json");
  const packageReceipt = readJson<LocalProductVideoPackageReceipt>(packagePath, "CONTENT_PRODUCT_PACKAGE_RECEIPT_MISSING");
  verifyPackageArtifacts(root, packageReceipt);

  const sources = [
    {
      fileName: "video.mp4",
      sourcePath: path.join(root, packageReceipt.video.output.relativePath),
      expectedSha256: packageReceipt.video.videoSha256,
      mediaType: "video/mp4",
    },
    {
      fileName: "preview.jpg",
      sourcePath: path.join(root, packageReceipt.video.review.previewRelativePath),
      expectedSha256: packageReceipt.video.review.previewSha256,
      mediaType: "image/jpeg",
    },
    {
      fileName: "review.html",
      sourcePath: path.join(root, packageReceipt.video.review.htmlRelativePath),
      expectedSha256: packageReceipt.video.review.htmlSha256,
      mediaType: "text/html; charset=utf-8",
    },
    {
      fileName: "script-ar.txt",
      sourcePath: path.join(root, packageReceipt.script.relativePath),
      expectedSha256: packageReceipt.script.sha256,
      mediaType: "text/plain; charset=utf-8",
    },
    {
      fileName: "storyboard.json",
      sourcePath: path.join(root, packageReceipt.storyboard.relativePath),
      expectedSha256: packageReceipt.storyboard.sha256,
      mediaType: "application/json",
    },
    {
      fileName: "captions-ar.vtt",
      sourcePath: path.join(root, packageReceipt.captions.relativePath),
      expectedSha256: packageReceipt.captions.sha256,
      mediaType: "text/vtt; charset=utf-8",
    },
    {
      fileName: "rights-manifest.json",
      sourcePath: path.join(root, packageReceipt.rightsManifest.relativePath),
      expectedSha256: packageReceipt.rightsManifest.sha256,
      mediaType: "application/json",
    },
  ];
  const files = sources.map(source => {
    const sourcePath = resolveInsideFile(root, source.sourcePath, "EXPORT_SOURCE");
    const bytes = readFileSync(sourcePath);
    const digest = sha256(bytes);
    if (digest !== source.expectedSha256) fail("CONTENT_PRODUCT_EXPORT_SOURCE_CORRUPT");
    return {
      fileName: source.fileName,
      sha256: digest,
      bytes: bytes.length,
      mediaType: source.mediaType,
    };
  });
  const bundleDirectory = path.join(jobDirectory, "manual-export");
  const directoryRelativePath = relative(root, bundleDirectory);
  const indexPath = path.join(bundleDirectory, "export-index.json");
  const receiptPath = path.join(bundleDirectory, "export-bundle-receipt.json");
  const indexValue = {
    schema: "HRB_LOCAL_PRODUCT_VIDEO_EXPORT_INDEX_V1",
    jobKey: input.jobKey,
    productRef: packageReceipt.productRef,
    packageRequestSha256: packageReceipt.requestSha256,
    videoSha256: packageReceipt.video.videoSha256,
    reviewReceiptSha256: exportManifest.reviewReceipt.sha256,
    authenticated: exportManifest.reviewReceipt.authenticated,
    ...(exportManifest.reviewReceipt.serverReceipt
      ? { serverReviewReceiptSha256: exportManifest.reviewReceipt.serverReceipt.sha256 }
      : {}),
    files,
    exportState: "MATERIALIZED_LOCAL_EXPORT",
    publishState: "NOT_PUBLISHED",
  };
  const indexText = JSON.stringify(indexValue, null, 2) + "\n";
  const stable = {
    receiptVersion: 1 as const,
    kind: "HRB_LOCAL_PRODUCT_VIDEO_EXPORT_BUNDLE" as const,
    jobKey: input.jobKey,
    productRef: packageReceipt.productRef,
    packageRequestSha256: packageReceipt.requestSha256,
    videoSha256: packageReceipt.video.videoSha256,
    reviewReceiptSha256: exportManifest.reviewReceipt.sha256,
    authenticated: exportManifest.reviewReceipt.authenticated,
    ...(exportManifest.reviewReceipt.serverReceipt
      ? { serverReviewReceiptSha256: exportManifest.reviewReceipt.serverReceipt.sha256 }
      : {}),
    directoryRelativePath,
    index: { relativePath: relative(root, indexPath), sha256: sha256(indexText) },
    files,
    exportState: "MATERIALIZED_LOCAL_EXPORT" as const,
    publishState: "NOT_PUBLISHED" as const,
  };

  if (existsSync(receiptPath)) {
    const existing = readJson<LocalProductVideoExportBundleReceipt>(receiptPath, "CONTENT_PRODUCT_EXPORT_BUNDLE_RECEIPT_CORRUPT");
    if (
      existing.kind !== "HRB_LOCAL_PRODUCT_VIDEO_EXPORT_BUNDLE" ||
      existing.receiptVersion !== 1 ||
      canonicalJson({ ...existing, replayed: false }) !== canonicalJson({ ...stable, replayed: false })
    ) fail("CONTENT_PRODUCT_EXPORT_BUNDLE_CONFLICT");
    if (sha256(readFileSync(resolveInsideFile(root, indexPath, "EXPORT_INDEX"))) !== existing.index.sha256) {
      fail("CONTENT_PRODUCT_EXPORT_BUNDLE_CORRUPT");
    }
    for (const file of existing.files) {
      const target = resolveInsideFile(root, path.join(bundleDirectory, file.fileName), "EXPORT_FILE");
      const bytes = readFileSync(target);
      if (bytes.length !== file.bytes || sha256(bytes) !== file.sha256) {
        fail("CONTENT_PRODUCT_EXPORT_BUNDLE_CORRUPT");
      }
    }
    return { ...existing, replayed: true };
  }
  if (existsSync(bundleDirectory)) fail("CONTENT_PRODUCT_EXPORT_BUNDLE_PARTIAL");

  const temporaryDirectory = `${bundleDirectory}.${randomUUID()}.tmp`;
  mkdirSync(temporaryDirectory, { recursive: false });
  try {
    for (const source of sources) {
      const target = path.join(temporaryDirectory, source.fileName);
      copyFileSync(resolveInsideFile(root, source.sourcePath, "EXPORT_SOURCE"), target);
      if (sha256(readFileSync(target)) !== source.expectedSha256) {
        fail("CONTENT_PRODUCT_EXPORT_COPY_CORRUPT");
      }
    }
    atomicWrite(path.join(temporaryDirectory, "export-index.json"), indexText);
    const receipt: LocalProductVideoExportBundleReceipt = { ...stable, replayed: false };
    atomicWrite(path.join(temporaryDirectory, "export-bundle-receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
    renameSync(temporaryDirectory, bundleDirectory);
    return receipt;
  } catch (error) {
    rmSync(temporaryDirectory, { recursive: true, force: true });
    if (error instanceof Error && error.message.startsWith("CONTENT_PRODUCT_")) throw error;
    fail("CONTENT_PRODUCT_EXPORT_BUNDLE_WRITE_FAILED");
  }
}

