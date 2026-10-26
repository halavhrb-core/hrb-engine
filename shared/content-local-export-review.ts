import { createHash } from "node:crypto";

export const LOCAL_PRODUCT_VIDEO_REVIEW_REASONS = {
  APPROVE_LOCAL_EXPORT: ["CONTENT_RIGHTS_VERIFIED"],
  REQUEST_CHANGES: [
    "COPY_CHANGE_REQUIRED",
    "VISUAL_CHANGE_REQUIRED",
    "PRODUCT_DATA_CHANGE_REQUIRED",
    "RIGHTS_EVIDENCE_CHANGE_REQUIRED",
  ],
  REJECT: ["RIGHTS_NOT_AUTHORIZED", "POLICY_RESTRICTED", "PRODUCT_NOT_ELIGIBLE"],
} as const;

export type LocalProductVideoReviewDecision = keyof typeof LOCAL_PRODUCT_VIDEO_REVIEW_REASONS;
export type LocalProductVideoReviewReason =
  (typeof LOCAL_PRODUCT_VIDEO_REVIEW_REASONS)[LocalProductVideoReviewDecision][number];

const SHA256 = /^[a-f0-9]{64}$/;
const ACTOR_ID = /^[0-9]{1,20}$/;

export function assertLocalProductVideoReviewDecision(
  decision: string,
  reasonCode: string,
): asserts decision is LocalProductVideoReviewDecision {
  if (!Object.hasOwn(LOCAL_PRODUCT_VIDEO_REVIEW_REASONS, decision)) {
    throw new Error("CONTENT_PRODUCT_REVIEW_DECISION_INVALID");
  }
  const reasons = LOCAL_PRODUCT_VIDEO_REVIEW_REASONS[decision as LocalProductVideoReviewDecision] as readonly string[];
  if (!reasons.includes(reasonCode)) throw new Error("CONTENT_PRODUCT_REVIEW_REASON_INVALID");
}

export type ServerLocalExportReviewPayload = {
  schema: "HRB_SERVER_LOCAL_EXPORT_REVIEW_V1";
  actorId: string;
  packageRequestSha256: string;
  videoSha256: string;
  localReviewReceiptSha256: string;
  decision: LocalProductVideoReviewDecision;
  reasonCode: LocalProductVideoReviewReason;
  authenticated: true;
  connectionState: "SERVER_RECORDED_LOCAL_REVIEW";
  publishState: "NOT_PUBLISHED";
};

export type ServerLocalExportReviewReceipt = {
  schema: "HRB_SERVER_LOCAL_EXPORT_REVIEW_RECEIPT_V1";
  eventId: string;
  actorBindingSha256: string;
  decisionBindingSha256: string;
  packageRequestSha256: string;
  videoSha256: string;
  localReviewReceiptSha256: string;
  decision: LocalProductVideoReviewDecision;
  reasonCode: LocalProductVideoReviewReason;
  authenticated: true;
  connectionState: "SERVER_RECORDED_LOCAL_REVIEW";
  reviewState: "APPROVED_LOCAL_EXPORT" | "CHANGES_REQUESTED" | "REJECTED";
  exportState: "READY_FOR_MANUAL_LOCAL_EXPORT" | "BLOCKED_CHANGES_REQUIRED" | "BLOCKED_REJECTED";
  nextAction: "PREPARE_MANUAL_EXPORT" | "REVISE_PACKAGE" | "START_NEW_AUTHORIZED_PACKAGE";
  publishState: "NOT_PUBLISHED";
  recordedAt: string;
  replayed: boolean;
};

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function canonicalPayload(payload: ServerLocalExportReviewPayload): string {
  return JSON.stringify({
    actorId: payload.actorId,
    authenticated: payload.authenticated,
    connectionState: payload.connectionState,
    decision: payload.decision,
    localReviewReceiptSha256: payload.localReviewReceiptSha256,
    packageRequestSha256: payload.packageRequestSha256,
    publishState: payload.publishState,
    reasonCode: payload.reasonCode,
    schema: payload.schema,
    videoSha256: payload.videoSha256,
  });
}

export function buildServerLocalExportReviewPayload(input: {
  actorId: string;
  packageRequestSha256: string;
  videoSha256: string;
  localReviewReceiptSha256: string;
  decision: string;
  reasonCode: string;
}): ServerLocalExportReviewPayload {
  if (!ACTOR_ID.test(input.actorId)) throw new Error("CONTENT_LOCAL_EXPORT_REVIEW_ACTOR_INVALID");
  for (const value of [input.packageRequestSha256, input.videoSha256, input.localReviewReceiptSha256]) {
    if (!SHA256.test(value)) throw new Error("CONTENT_LOCAL_EXPORT_REVIEW_HASH_INVALID");
  }
  assertLocalProductVideoReviewDecision(input.decision, input.reasonCode);
  return {
    schema: "HRB_SERVER_LOCAL_EXPORT_REVIEW_V1",
    actorId: input.actorId,
    packageRequestSha256: input.packageRequestSha256,
    videoSha256: input.videoSha256,
    localReviewReceiptSha256: input.localReviewReceiptSha256,
    decision: input.decision,
    reasonCode: input.reasonCode as LocalProductVideoReviewReason,
    authenticated: true,
    connectionState: "SERVER_RECORDED_LOCAL_REVIEW",
    publishState: "NOT_PUBLISHED",
  };
}

export function classifyServerLocalExportReviewReplay(
  existing: unknown,
  requested: ServerLocalExportReviewPayload,
): ServerLocalExportReviewPayload {
  if (!existing || typeof existing !== "object") throw new Error("CONTENT_LOCAL_EXPORT_REVIEW_EVENT_CORRUPT");
  const payload = existing as ServerLocalExportReviewPayload;
  if (payload.schema !== "HRB_SERVER_LOCAL_EXPORT_REVIEW_V1") {
    throw new Error("CONTENT_LOCAL_EXPORT_REVIEW_EVENT_CORRUPT");
  }
  const normalized = buildServerLocalExportReviewPayload(payload);
  if (canonicalPayload(normalized) !== canonicalPayload(requested)) {
    throw new Error("CONTENT_LOCAL_EXPORT_REVIEW_CONFLICT");
  }
  return normalized;
}

export function toServerLocalExportReviewReceipt(
  payload: ServerLocalExportReviewPayload,
  eventId: string | number | bigint,
  recordedAt: string | Date,
  replayed: boolean,
): ServerLocalExportReviewReceipt {
  const time = recordedAt instanceof Date ? recordedAt.toISOString() : new Date(recordedAt).toISOString();
  if (!Number.isFinite(Date.parse(time))) throw new Error("CONTENT_LOCAL_EXPORT_REVIEW_TIME_INVALID");
  const outcome = payload.decision === "APPROVE_LOCAL_EXPORT"
    ? { reviewState: "APPROVED_LOCAL_EXPORT" as const, exportState: "READY_FOR_MANUAL_LOCAL_EXPORT" as const, nextAction: "PREPARE_MANUAL_EXPORT" as const }
    : payload.decision === "REQUEST_CHANGES"
      ? { reviewState: "CHANGES_REQUESTED" as const, exportState: "BLOCKED_CHANGES_REQUIRED" as const, nextAction: "REVISE_PACKAGE" as const }
      : { reviewState: "REJECTED" as const, exportState: "BLOCKED_REJECTED" as const, nextAction: "START_NEW_AUTHORIZED_PACKAGE" as const };
  return {
    schema: "HRB_SERVER_LOCAL_EXPORT_REVIEW_RECEIPT_V1",
    eventId: String(eventId),
    actorBindingSha256: hash(payload.actorId),
    decisionBindingSha256: hash(canonicalPayload(payload)),
    packageRequestSha256: payload.packageRequestSha256,
    videoSha256: payload.videoSha256,
    localReviewReceiptSha256: payload.localReviewReceiptSha256,
    decision: payload.decision,
    reasonCode: payload.reasonCode,
    authenticated: true,
    connectionState: "SERVER_RECORDED_LOCAL_REVIEW",
    ...outcome,
    publishState: "NOT_PUBLISHED",
    recordedAt: time,
    replayed,
  };
}
