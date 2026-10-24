import {
  FAST_CONTENT_PIPELINE,
  type ContentPipelineStageId,
} from "./content-production.ts";

export type ContentJobStatus =
  | "PENDING"
  | "RUNNING"
  | "WAITING_RETRY"
  | "REVIEW_REQUIRED"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type ContentStageRunStatus =
  | "RUNNING"
  | "SUCCEEDED"
  | "RETRYABLE"
  | "FAILED"
  | "CANCELLED";

export type ContentJobIdentity = {
  tenantId: string;
  idempotencyKey: string;
  requestSha256: string;
};

const SHA256 = /^[a-f0-9]{64}$/;
const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,127}$/;

export function assertContentJobIdentity(identity: ContentJobIdentity): void {
  if (!identity.tenantId || identity.tenantId.length > 64) {
    throw new Error("CONTENT_JOB_TENANT_INVALID");
  }
  if (!IDENTIFIER.test(identity.idempotencyKey)) {
    throw new Error("CONTENT_JOB_IDEMPOTENCY_KEY_INVALID");
  }
  if (!SHA256.test(identity.requestSha256)) {
    throw new Error("CONTENT_JOB_REQUEST_HASH_INVALID");
  }
}

export function classifyContentJobReplay(
  existing: ContentJobIdentity,
  incoming: ContentJobIdentity,
): "REPLAY" | "NEW" {
  assertContentJobIdentity(incoming);
  if (
    existing.tenantId !== incoming.tenantId ||
    existing.idempotencyKey !== incoming.idempotencyKey
  ) {
    return "NEW";
  }
  if (existing.requestSha256 !== incoming.requestSha256) {
    throw new Error("CONTENT_JOB_IDEMPOTENCY_CONFLICT");
  }
  return "REPLAY";
}

export function canClaimContentJob(
  status: ContentJobStatus,
  leaseExpiresAt: Date | null,
  now: Date,
  ownerApproved = false,
): boolean {
  if (status === "PENDING" || status === "WAITING_RETRY") return true;
  if (status === "REVIEW_REQUIRED") return ownerApproved;
  return status === "RUNNING" && leaseExpiresAt !== null && leaseExpiresAt <= now;
}

export function assertContentJobLease(
  expectedToken: string,
  providedToken: string,
  leaseExpiresAt: Date,
  now: Date,
): void {
  if (!expectedToken || expectedToken !== providedToken) {
    throw new Error("CONTENT_JOB_LEASE_TOKEN_INVALID");
  }
  if (leaseExpiresAt <= now) throw new Error("CONTENT_JOB_LEASE_EXPIRED");
}

export function assertContentJobLeaseSeconds(seconds: number): void {
  if (!Number.isInteger(seconds) || seconds < 30 || seconds > 600) {
    throw new Error("CONTENT_JOB_LEASE_DURATION_INVALID");
  }
}

export function readyContentStages(
  succeeded: ReadonlySet<ContentPipelineStageId>,
  active: ReadonlySet<ContentPipelineStageId> = new Set(),
): ContentPipelineStageId[] {
  return FAST_CONTENT_PIPELINE
    .filter(stage => !succeeded.has(stage.id) && !active.has(stage.id))
    .filter(stage => stage.dependsOn.every(dependency => succeeded.has(dependency)))
    .map(stage => stage.id);
}

export function assertContentStageCanStart(
  stageId: ContentPipelineStageId,
  succeeded: ReadonlySet<ContentPipelineStageId>,
  active: ReadonlySet<ContentPipelineStageId>,
  ownerApproved: boolean,
): void {
  if (!readyContentStages(succeeded, active).includes(stageId)) {
    throw new Error("CONTENT_STAGE_DEPENDENCY_NOT_READY");
  }
  if (stageId === "PUBLISH_DRAFT" && !ownerApproved) {
    throw new Error("CONTENT_STAGE_OWNER_APPROVAL_REQUIRED");
  }
}

export function contentJobStatusAfterStage(
  stageId: ContentPipelineStageId,
  runStatus: ContentStageRunStatus,
): ContentJobStatus {
  if (runStatus === "RETRYABLE") return "WAITING_RETRY";
  if (runStatus === "FAILED") return "FAILED";
  if (runStatus === "CANCELLED") return "CANCELLED";
  if (runStatus !== "SUCCEEDED") return "RUNNING";
  if (stageId === "REVIEW") return "REVIEW_REQUIRED";
  if (stageId === "PUBLISH_DRAFT") return "COMPLETED";
  return "RUNNING";
}

export function assertContentStageCostMicros(costMicros: number): void {
  if (!Number.isSafeInteger(costMicros) || costMicros < 0) {
    throw new Error("CONTENT_STAGE_COST_INVALID");
  }
}
