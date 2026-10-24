import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import { FAST_CONTENT_PIPELINE, type ContentPipelineStageId } from "../../shared/content-production";
import {
  assertContentJobIdentity,
  assertContentJobLeaseSeconds,
  assertContentStageCanStart,
  assertContentStageCostMicros,
  classifyContentJobReplay,
  contentJobStatusAfterStage,
  type ContentStageRunStatus,
} from "../../shared/content-job-state";

type RowResult = { rows?: unknown[] };
type JobRow = {
  job_id: string; tenant_id: string; idempotency_key: string;
  request_sha256: string; pipeline_sha256: string; status: string;
  current_stage: ContentPipelineStageId | null; lease_token: string | null;
  lease_expires_at: string | Date | null;
  approved_by: string | null; approval_reference: string | null;
  approved_at: string | Date | null;
};
type StageRow = {
  tenant_id: string; job_id: string; stage_id: ContentPipelineStageId;
  attempt: number; idempotency_key: string; input_sha256: string;
  status: ContentStageRunStatus;
};
const SHA256 = /^[a-f0-9]{64}$/;

function first<T>(result: RowResult): T | null {
  return (result.rows?.[0] as T | undefined) ?? null;
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("CONTENT_JOB_DATABASE_UNAVAILABLE");
  return db;
}

export async function createOrResumeContentJob(input: {
  tenantId: string; idempotencyKey: string; requestSha256: string;
  pipelineSha256: string; payload: Record<string, unknown>;
}) {
  assertContentJobIdentity(input);
  if (!SHA256.test(input.pipelineSha256)) throw new Error("CONTENT_PIPELINE_HASH_INVALID");
  const db = await requireDb();
  return db.transaction(async tx => {
    const found = first<JobRow>(await tx.execute(sql`
      SELECT job_id, tenant_id, idempotency_key, request_sha256, pipeline_sha256,
             status, current_stage, lease_token, lease_expires_at
      FROM content_jobs
      WHERE tenant_id = ${input.tenantId} AND idempotency_key = ${input.idempotencyKey}
      FOR UPDATE
    `));
    if (found) {
      classifyContentJobReplay(
        { tenantId: found.tenant_id, idempotencyKey: found.idempotency_key, requestSha256: found.request_sha256 },
        input,
      );
      if (found.pipeline_sha256 !== input.pipelineSha256) throw new Error("CONTENT_JOB_PIPELINE_VERSION_CONFLICT");
      return { job: found, replayed: true };
    }
    const jobId = randomUUID();
    const created = first<JobRow>(await tx.execute(sql`
      INSERT INTO content_jobs (
        job_id, tenant_id, idempotency_key, request_sha256, pipeline_sha256,
        status, current_stage, input_json
      ) VALUES (
        ${jobId}, ${input.tenantId}, ${input.idempotencyKey}, ${input.requestSha256},
        ${input.pipelineSha256}, 'PENDING', 'BRIEF', ${JSON.stringify(input.payload)}::jsonb
      )
      RETURNING job_id, tenant_id, idempotency_key, request_sha256, pipeline_sha256,
                status, current_stage, lease_token, lease_expires_at
    `));
    await tx.execute(sql`
      INSERT INTO content_job_events (tenant_id, job_id, event_type, stage_id)
      VALUES (${input.tenantId}, ${jobId}, 'JOB_CREATED', 'BRIEF')
    `);
    return { job: created, replayed: false };
  });
}

export async function claimContentJob(input: {
  tenantId: string; jobId: string; workerId: string; leaseSeconds: number;
}) {
  assertContentJobLeaseSeconds(input.leaseSeconds);
  if (!input.workerId || input.workerId.length > 128) throw new Error("CONTENT_JOB_WORKER_INVALID");
  const db = await requireDb();
  const leaseToken = randomUUID();
  const claimed = first<JobRow>(await db.execute(sql`
    UPDATE content_jobs
    SET status = 'RUNNING', lease_owner = ${input.workerId}, lease_token = ${leaseToken},
        lease_expires_at = NOW() + (${input.leaseSeconds} * INTERVAL '1 second'),
        heartbeat_at = NOW(), updated_at = NOW()
    WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
      AND (
        status IN ('PENDING', 'WAITING_RETRY')
        OR (status = 'REVIEW_REQUIRED' AND approved_at IS NOT NULL)
        OR (status = 'RUNNING' AND lease_expires_at <= NOW())
      )
    RETURNING job_id, tenant_id, idempotency_key, request_sha256, pipeline_sha256,
              status, current_stage, lease_token, lease_expires_at
  `));
  if (!claimed) throw new Error("CONTENT_JOB_NOT_CLAIMABLE");
  return claimed;
}

export async function approveContentJobForPublish(input: {
  tenantId: string; jobId: string; approvedBy: string; approvalReference: string;
}) {
  if (!input.approvedBy || input.approvedBy.length > 64) throw new Error("CONTENT_JOB_APPROVER_INVALID");
  if (!/^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,127}$/.test(input.approvalReference)) {
    throw new Error("CONTENT_JOB_APPROVAL_REFERENCE_INVALID");
  }
  const db = await requireDb();
  return db.transaction(async tx => {
    const job = first<JobRow>(await tx.execute(sql`
      SELECT job_id, tenant_id, idempotency_key, request_sha256, pipeline_sha256,
             status, current_stage, lease_token, lease_expires_at,
             approved_by, approval_reference, approved_at
      FROM content_jobs
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
      FOR UPDATE
    `));
    if (!job) throw new Error("CONTENT_JOB_NOT_FOUND");
    if (job.approved_at) {
      if (job.approved_by !== input.approvedBy || job.approval_reference !== input.approvalReference) {
        throw new Error("CONTENT_JOB_APPROVAL_CONFLICT");
      }
      return { approved: true, replayed: true, approvedAt: job.approved_at };
    }
    if (job.status !== "REVIEW_REQUIRED" || job.current_stage !== "REVIEW") {
      throw new Error("CONTENT_JOB_NOT_READY_FOR_APPROVAL");
    }
    const approved = first<{ approved_at: string | Date }>(await tx.execute(sql`
      UPDATE content_jobs
      SET approved_by = ${input.approvedBy}, approval_reference = ${input.approvalReference},
          approved_at = NOW(), updated_at = NOW()
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
      RETURNING approved_at
    `));
    await tx.execute(sql`
      INSERT INTO content_job_events (tenant_id, job_id, event_type, stage_id, payload_json)
      VALUES (${input.tenantId}, ${input.jobId}, 'OWNER_APPROVED', 'PUBLISH_DRAFT',
              ${JSON.stringify({ approvedBy: input.approvedBy, approvalReference: input.approvalReference })}::jsonb)
    `);
    return { approved: true, replayed: false, approvedAt: approved?.approved_at ?? null };
  });
}

export async function heartbeatContentJob(input: {
  tenantId: string; jobId: string; leaseToken: string; leaseSeconds: number;
}) {
  assertContentJobLeaseSeconds(input.leaseSeconds);
  const db = await requireDb();
  const row = first(await db.execute(sql`
    UPDATE content_jobs
    SET heartbeat_at = NOW(),
        lease_expires_at = NOW() + (${input.leaseSeconds} * INTERVAL '1 second'),
        updated_at = NOW()
    WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
      AND status = 'RUNNING' AND lease_token = ${input.leaseToken}
      AND lease_expires_at > NOW()
    RETURNING job_id
  `));
  if (!row) throw new Error("CONTENT_JOB_HEARTBEAT_REJECTED");
  return { accepted: true };
}

export async function startContentStage(input: {
  tenantId: string; jobId: string; leaseToken: string;
  stageId: ContentPipelineStageId; idempotencyKey: string;
  inputSha256: string;
}) {
  assertContentJobIdentity({ tenantId: input.tenantId, idempotencyKey: input.idempotencyKey, requestSha256: input.inputSha256 });
  const stage = FAST_CONTENT_PIPELINE.find(item => item.id === input.stageId);
  if (!stage) throw new Error("CONTENT_STAGE_UNKNOWN");
  const db = await requireDb();
  return db.transaction(async tx => {
    const job = first<{ job_id: string; approved_at: string | Date | null }>(await tx.execute(sql`
      SELECT job_id, approved_at FROM content_jobs
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
        AND status = 'RUNNING' AND lease_token = ${input.leaseToken}
        AND lease_expires_at > NOW()
      FOR UPDATE
    `));
    if (!job) throw new Error("CONTENT_JOB_LEASE_REJECTED");

    const replay = first<StageRow>(await tx.execute(sql`
      SELECT tenant_id, job_id, stage_id, attempt, idempotency_key, input_sha256, status
      FROM content_stage_runs
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
        AND stage_id = ${input.stageId} AND idempotency_key = ${input.idempotencyKey}
      FOR UPDATE
    `));
    if (replay) {
      if (replay.input_sha256 !== input.inputSha256) throw new Error("CONTENT_STAGE_IDEMPOTENCY_CONFLICT");
      return { stageRun: replay, replayed: true };
    }

    const state = await tx.execute(sql`
      SELECT stage_id, status FROM content_stage_runs
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
        AND status IN ('RUNNING', 'SUCCEEDED')
    `);
    const rows = state.rows as Array<{ stage_id: ContentPipelineStageId; status: ContentStageRunStatus }>;
    const succeeded = new Set(rows.filter(row => row.status === "SUCCEEDED").map(row => row.stage_id));
    const active = new Set(rows.filter(row => row.status === "RUNNING").map(row => row.stage_id));
    assertContentStageCanStart(input.stageId, succeeded, active, job.approved_at !== null);

    const next = first<{ next_attempt: number | string }>(await tx.execute(sql`
      SELECT COALESCE(MAX(attempt), 0) + 1 AS next_attempt
      FROM content_stage_runs
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId} AND stage_id = ${input.stageId}
    `));
    const attempt = Number(next?.next_attempt ?? 1);
    const created = first<StageRow>(await tx.execute(sql`
      INSERT INTO content_stage_runs (
        tenant_id, job_id, stage_id, attempt, idempotency_key,
        input_sha256, provider_slot, status
      ) VALUES (
        ${input.tenantId}, ${input.jobId}, ${input.stageId}, ${attempt},
        ${input.idempotencyKey}, ${input.inputSha256}, ${stage.provider}, 'RUNNING'
      )
      RETURNING tenant_id, job_id, stage_id, attempt, idempotency_key, input_sha256, status
    `));
    await tx.execute(sql`
      UPDATE content_jobs SET current_stage = ${input.stageId}, updated_at = NOW()
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
    `);
    await tx.execute(sql`
      INSERT INTO content_job_events (tenant_id, job_id, event_type, stage_id, payload_json)
      VALUES (${input.tenantId}, ${input.jobId}, 'STAGE_STARTED', ${input.stageId},
              ${JSON.stringify({ attempt, provider: stage.provider })}::jsonb)
    `);
    return { stageRun: created, replayed: false };
  });
}

export async function finishContentStage(input: {
  tenantId: string; jobId: string; leaseToken: string;
  stageId: ContentPipelineStageId; attempt: number;
  status: Exclude<ContentStageRunStatus, "RUNNING">;
  output?: Record<string, unknown>; costMicros: number; errorCode?: string;
}) {
  assertContentStageCostMicros(input.costMicros);
  if (input.errorCode && input.errorCode.length > 64) throw new Error("CONTENT_STAGE_ERROR_CODE_INVALID");
  const nextStatus = contentJobStatusAfterStage(input.stageId, input.status);
  const clearLease = nextStatus !== "RUNNING";
  const db = await requireDb();
  return db.transaction(async tx => {
    const job = first(await tx.execute(sql`
      SELECT job_id FROM content_jobs
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
        AND status = 'RUNNING' AND lease_token = ${input.leaseToken}
        AND lease_expires_at > NOW()
      FOR UPDATE
    `));
    if (!job) throw new Error("CONTENT_JOB_LEASE_REJECTED");

    const finished = first<StageRow>(await tx.execute(sql`
      UPDATE content_stage_runs
      SET status = ${input.status},
          output_json = ${input.output ? JSON.stringify(input.output) : null}::jsonb,
          cost_micros = ${input.costMicros}, error_code = ${input.errorCode ?? null},
          heartbeat_at = NOW(), finished_at = NOW()
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
        AND stage_id = ${input.stageId} AND attempt = ${input.attempt}
        AND status = 'RUNNING'
      RETURNING tenant_id, job_id, stage_id, attempt, idempotency_key, input_sha256, status
    `));
    if (!finished) throw new Error("CONTENT_STAGE_RUN_NOT_ACTIVE");

    await tx.execute(sql`
      UPDATE content_jobs
      SET status = ${nextStatus}, current_stage = ${input.stageId},
          cost_micros = cost_micros + ${input.costMicros},
          result_json = CASE WHEN ${input.stageId} IN ('REVIEW', 'PUBLISH_DRAFT')
            THEN ${input.output ? JSON.stringify(input.output) : null}::jsonb ELSE result_json END,
          lease_owner = CASE WHEN ${clearLease} THEN NULL ELSE lease_owner END,
          lease_token = CASE WHEN ${clearLease} THEN NULL ELSE lease_token END,
          lease_expires_at = CASE WHEN ${clearLease} THEN NULL ELSE lease_expires_at END,
          completed_at = CASE WHEN ${nextStatus} = 'COMPLETED' THEN NOW() ELSE completed_at END,
          updated_at = NOW()
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
    `);
    await tx.execute(sql`
      INSERT INTO content_job_events (tenant_id, job_id, event_type, stage_id, payload_json)
      VALUES (${input.tenantId}, ${input.jobId}, 'STAGE_FINISHED', ${input.stageId},
              ${JSON.stringify({ attempt: input.attempt, status: input.status, nextStatus, costMicros: input.costMicros })}::jsonb)
    `);
    return { stageRun: finished, jobStatus: nextStatus };
  });
}
