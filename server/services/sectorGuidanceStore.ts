import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  assertGuidanceTask,
  normalizeSectorGuidanceListWindow,
  guidanceAttemptMetrics,
  sectorGuidance,
  type SectorGuidanceId,
  type GuidanceStopReason,
  type GuidanceErrorCode,
  type GuidanceAttemptFilter,
} from "../../shared/sector-guidance";
import { getDb } from "../db";
import { buildExecutionTruth } from "../../shared/execution-truth";

type AttemptState = "STARTED" | "COMPLETED" | "ABANDONED";

type AttemptRow = {
  attempt_id: string;
  tenant_id: string;
  actor_open_id: string;
  guidance_id: SectorGuidanceId;
  task_code: string;
  idempotency_key: string;
  request_sha256: string;
  state: AttemptState;
  error_count: number;
  resume_count: number;
  last_error_code: string | null;
  started_at: string | Date;
  last_resumed_at: string | Date | null;
  completed_at: string | Date | null;
  updated_at: string | Date;
};

function first<T>(result: { rows?: unknown[] }): T | null {
  return (result.rows?.[0] as T | undefined) ?? null;
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("SECTOR_GUIDANCE_DATABASE_UNAVAILABLE");
  return db;
}

function requestHash(input: {
  tenantId: string;
  actorOpenId: string;
  guidanceId: SectorGuidanceId;
  taskCode: string;
}): string {
  return createHash("sha256").update(JSON.stringify([
    input.tenantId,
    input.actorOpenId,
    input.guidanceId,
    input.taskCode,
  ])).digest("hex");
}

function readback(attempt: AttemptRow, events: unknown[]) {
  const receiptRef = (events.at(-1) as { event_id?: string } | undefined)?.event_id ?? null;
  return {
    attempt,
    guidance: sectorGuidance(attempt.guidance_id),
    metrics: guidanceAttemptMetrics({
      state: attempt.state,
      startedAt: attempt.started_at,
      completedAt: attempt.completed_at,
      errorCount: Number(attempt.error_count),
      resumeCount: Number(attempt.resume_count),
    }),
    events,
    truth: buildExecutionTruth({
      commandRef: "sectorTemplateSetup.guidance.readback",
      attempted: true,
      receiptRef,
      simulation: true,
    }),
  };
}

export async function startSectorGuidanceAttempt(input: {
  tenantId: string;
  actorOpenId: string;
  guidanceId: SectorGuidanceId;
  taskCode: string;
  idempotencyKey: string;
}) {
  assertGuidanceTask(input.guidanceId, input.taskCode);
  const requestSha256 = requestHash(input);
  const db = await requireDb();
  return db.transaction(async tx => {
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(hashtextextended(
        ${`sector-guidance:${input.tenantId}:${input.idempotencyKey}`}, 0
      ))
    `);
    const existing = first<AttemptRow>(await tx.execute(sql`
      SELECT attempt_id,tenant_id,actor_open_id,guidance_id,task_code,idempotency_key,
             request_sha256,state,error_count,resume_count,last_error_code,started_at,
             last_resumed_at,completed_at,updated_at
      FROM tenant_sector_guidance_attempts
      WHERE tenant_id=${input.tenantId} AND idempotency_key=${input.idempotencyKey}
      FOR UPDATE
    `));
    if (existing) {
      if (existing.request_sha256 !== requestSha256) throw new Error("SECTOR_GUIDANCE_IDEMPOTENCY_CONFLICT");
      return { attempt: existing, replayed: true };
    }

    const attemptId = randomUUID();
    const created = first<AttemptRow>(await tx.execute(sql`
      INSERT INTO tenant_sector_guidance_attempts (
        attempt_id,tenant_id,actor_open_id,guidance_id,task_code,idempotency_key,request_sha256
      ) VALUES (
        ${attemptId},${input.tenantId},${input.actorOpenId},${input.guidanceId},
        ${input.taskCode},${input.idempotencyKey},${requestSha256}
      ) RETURNING attempt_id,tenant_id,actor_open_id,guidance_id,task_code,idempotency_key,
                  request_sha256,state,error_count,resume_count,last_error_code,started_at,
                  last_resumed_at,completed_at,updated_at
    `));
    await tx.execute(sql`
      INSERT INTO tenant_sector_guidance_events (
        event_id,tenant_id,attempt_id,operation_key,event_type
      ) VALUES (${randomUUID()},${input.tenantId},${attemptId},'start','ATTEMPT_STARTED')
    `);
    return { attempt: created, replayed: false };
  });
}

async function mutateAttempt(input: {
  tenantId: string;
  actorOpenId: string;
  attemptId: string;
  operationKey: string;
  eventType: "ATTEMPT_RESUMED" | "ERROR_RECORDED" | "ATTEMPT_COMPLETED" | "ATTEMPT_ABANDONED";
  errorCode?: string;
}) {
  const db = await requireDb();
  return db.transaction(async tx => {
    const attempt = first<AttemptRow>(await tx.execute(sql`
      SELECT attempt_id,tenant_id,actor_open_id,guidance_id,task_code,idempotency_key,
             request_sha256,state,error_count,resume_count,last_error_code,started_at,
             last_resumed_at,completed_at,updated_at
      FROM tenant_sector_guidance_attempts
      WHERE tenant_id=${input.tenantId} AND attempt_id=${input.attemptId}::uuid
      FOR UPDATE
    `));
    if (!attempt) throw new Error("SECTOR_GUIDANCE_ATTEMPT_NOT_FOUND");
    if (attempt.actor_open_id !== input.actorOpenId) throw new Error("SECTOR_GUIDANCE_ACTOR_FORBIDDEN");

    const event = first<{ event_type: string; error_code: string | null }>(await tx.execute(sql`
      SELECT event_type,error_code FROM tenant_sector_guidance_events
      WHERE tenant_id=${input.tenantId} AND attempt_id=${input.attemptId}::uuid
        AND operation_key=${input.operationKey} LIMIT 1
    `));
    if (event) {
      if (event.event_type !== input.eventType || event.error_code !== (input.errorCode ?? null)) {
        throw new Error("SECTOR_GUIDANCE_OPERATION_CONFLICT");
      }
      return { attempt, replayed: true };
    }

    if (attempt.state === "COMPLETED") {
      if (input.eventType === "ATTEMPT_COMPLETED") return { attempt, replayed: true };
      throw new Error("SECTOR_GUIDANCE_ATTEMPT_ALREADY_COMPLETED");
    }
    if (attempt.state === "ABANDONED") throw new Error("SECTOR_GUIDANCE_ATTEMPT_ABANDONED");

    const update = input.eventType === "ATTEMPT_RESUMED" ? sql`
        UPDATE tenant_sector_guidance_attempts
        SET resume_count=resume_count+1,last_resumed_at=now(),updated_at=now()
        WHERE tenant_id=${input.tenantId} AND attempt_id=${input.attemptId}::uuid
        RETURNING attempt_id,tenant_id,actor_open_id,guidance_id,task_code,idempotency_key,
                  request_sha256,state,error_count,resume_count,last_error_code,started_at,
                  last_resumed_at,completed_at,updated_at
      ` : input.eventType === "ERROR_RECORDED" ? sql`
        UPDATE tenant_sector_guidance_attempts
        SET error_count=error_count+1,last_error_code=${input.errorCode ?? null},updated_at=now()
        WHERE tenant_id=${input.tenantId} AND attempt_id=${input.attemptId}::uuid
        RETURNING attempt_id,tenant_id,actor_open_id,guidance_id,task_code,idempotency_key,
                  request_sha256,state,error_count,resume_count,last_error_code,started_at,
                  last_resumed_at,completed_at,updated_at
      ` : input.eventType === "ATTEMPT_ABANDONED" ? sql`
        UPDATE tenant_sector_guidance_attempts
        SET state='ABANDONED',updated_at=now()
        WHERE tenant_id=${input.tenantId} AND attempt_id=${input.attemptId}::uuid
        RETURNING attempt_id,tenant_id,actor_open_id,guidance_id,task_code,idempotency_key,
                  request_sha256,state,error_count,resume_count,last_error_code,started_at,
                  last_resumed_at,completed_at,updated_at
      ` : sql`
        UPDATE tenant_sector_guidance_attempts
        SET state='COMPLETED',completed_at=now(),updated_at=now()
        WHERE tenant_id=${input.tenantId} AND attempt_id=${input.attemptId}::uuid
        RETURNING attempt_id,tenant_id,actor_open_id,guidance_id,task_code,idempotency_key,
                  request_sha256,state,error_count,resume_count,last_error_code,started_at,
                  last_resumed_at,completed_at,updated_at
      `;
    const changed = first<AttemptRow>(await tx.execute(update));
    await tx.execute(sql`
      INSERT INTO tenant_sector_guidance_events (
        event_id,tenant_id,attempt_id,operation_key,event_type,error_code
      ) VALUES (
        ${randomUUID()},${input.tenantId},${input.attemptId}::uuid,${input.operationKey},
        ${input.eventType},${input.errorCode ?? null}
      )
    `);
    return { attempt: changed, replayed: false };
  });
}

export function resumeSectorGuidanceAttempt(input: {
  tenantId: string; actorOpenId: string; attemptId: string; operationKey: string;
}) {
  return mutateAttempt({ ...input, eventType: "ATTEMPT_RESUMED" });
}

export function recordSectorGuidanceError(input: {
  tenantId: string; actorOpenId: string; attemptId: string; operationKey: string; errorCode: GuidanceErrorCode;
}) {
  return mutateAttempt({ ...input, eventType: "ERROR_RECORDED" });
}

export function completeSectorGuidanceAttempt(input: {
  tenantId: string; actorOpenId: string; attemptId: string; operationKey: string;
}) {
  return mutateAttempt({ ...input, eventType: "ATTEMPT_COMPLETED" });
}

export function abandonSectorGuidanceAttempt(input: {
  tenantId: string; actorOpenId: string; attemptId: string; operationKey: string; reasonCode: GuidanceStopReason;
}) {
  return mutateAttempt({ ...input, eventType: "ATTEMPT_ABANDONED", errorCode: input.reasonCode });
}

export async function getSectorGuidanceAttempt(input: { tenantId: string; actorOpenId: string; attemptId: string }) {
  const db = await requireDb();
  const attempt = first<AttemptRow>(await db.execute(sql`
    SELECT attempt_id,tenant_id,actor_open_id,guidance_id,task_code,idempotency_key,
           request_sha256,state,error_count,resume_count,last_error_code,started_at,
           last_resumed_at,completed_at,updated_at
    FROM tenant_sector_guidance_attempts
    WHERE tenant_id=${input.tenantId} AND attempt_id=${input.attemptId}::uuid LIMIT 1
  `));
  if (!attempt) throw new Error("SECTOR_GUIDANCE_ATTEMPT_NOT_FOUND");
  if (attempt.actor_open_id !== input.actorOpenId) throw new Error("SECTOR_GUIDANCE_ACTOR_FORBIDDEN");
  const events = (await db.execute(sql`
    SELECT event_id,operation_key,event_type,error_code,created_at
    FROM tenant_sector_guidance_events
    WHERE tenant_id=${input.tenantId} AND attempt_id=${input.attemptId}::uuid
    ORDER BY created_at,event_id
  `)).rows;
  return readback(attempt, events);
}

export async function listRecentSectorGuidanceAttempts(input: {
  tenantId: string;
  actorOpenId: string;
  limit: number;
  filterState?: GuidanceAttemptFilter;
  snapshotAt?: string;
  beforeUpdatedAt?: string;
  beforeAttemptId?: string;
}) {
  const window = normalizeSectorGuidanceListWindow(input);
  const db = await requireDb();
  const pageSize = window.limit + 1;
  const databaseSnapshot = window.snapshotAt ?? first<{ snapshot_at: string | Date }>(await db.execute(sql`
    SELECT statement_timestamp() AS snapshot_at
  `))?.snapshot_at;
  if (!databaseSnapshot) throw new Error("SECTOR_GUIDANCE_LIST_SNAPSHOT_UNAVAILABLE");
  const snapshotAt = new Date(databaseSnapshot).toISOString();
  const result = window.beforeUpdatedAt ? await db.execute(sql`
    SELECT a.attempt_id,a.guidance_id,a.task_code,a.state,a.error_count,a.resume_count,a.last_error_code,
           a.started_at,a.last_resumed_at,a.completed_at,a.updated_at,stop.error_code AS stop_reason_code
    FROM tenant_sector_guidance_attempts a
    LEFT JOIN LATERAL (
      SELECT e.error_code FROM tenant_sector_guidance_events e
      WHERE e.tenant_id=${input.tenantId} AND e.attempt_id=a.attempt_id
        AND e.event_type='ATTEMPT_ABANDONED'
      ORDER BY e.created_at DESC,e.event_id DESC LIMIT 1
    ) stop ON true
    WHERE a.tenant_id=${input.tenantId} AND a.actor_open_id=${input.actorOpenId}
      AND a.updated_at <= ${snapshotAt}::timestamptz
      AND (${window.filterState}='ALL' OR a.state=${window.filterState})
      AND (a.updated_at,a.attempt_id) < (${window.beforeUpdatedAt}::timestamptz,${window.beforeAttemptId}::uuid)
    ORDER BY a.updated_at DESC,a.attempt_id DESC LIMIT ${pageSize}
  `) : await db.execute(sql`
    SELECT a.attempt_id,a.guidance_id,a.task_code,a.state,a.error_count,a.resume_count,a.last_error_code,
           a.started_at,a.last_resumed_at,a.completed_at,a.updated_at,stop.error_code AS stop_reason_code
    FROM tenant_sector_guidance_attempts a
    LEFT JOIN LATERAL (
      SELECT e.error_code FROM tenant_sector_guidance_events e
      WHERE e.tenant_id=${input.tenantId} AND e.attempt_id=a.attempt_id
        AND e.event_type='ATTEMPT_ABANDONED'
      ORDER BY e.created_at DESC,e.event_id DESC LIMIT 1
    ) stop ON true
    WHERE a.tenant_id=${input.tenantId} AND a.actor_open_id=${input.actorOpenId}
      AND a.updated_at <= ${snapshotAt}::timestamptz
      AND (${window.filterState}='ALL' OR a.state=${window.filterState})
    ORDER BY a.updated_at DESC,a.attempt_id DESC LIMIT ${pageSize}
  `);
  const page = (result.rows as Array<Pick<AttemptRow,
    "attempt_id" | "guidance_id" | "task_code" | "state" | "error_count" | "resume_count" |
    "last_error_code" | "started_at" | "last_resumed_at" | "completed_at" | "updated_at"
  > & { stop_reason_code: GuidanceStopReason | null }>).slice(0, window.limit);
  const attempts = page.map(attempt => ({
    ...attempt,
    guidanceTitleAr: sectorGuidance(attempt.guidance_id).titleAr,
    resumePath: sectorGuidance(attempt.guidance_id).firstTask.path,
    stopReasonCode: attempt.stop_reason_code,
    nextAction: attempt.state === "STARTED" ? "RESUME" as const
      : attempt.state === "COMPLETED" ? "VIEW_RESULT" as const
        : "START_NEW" as const,
    metrics: guidanceAttemptMetrics({
      state: attempt.state,
      startedAt: attempt.started_at,
      completedAt: attempt.completed_at,
      errorCount: Number(attempt.error_count),
      resumeCount: Number(attempt.resume_count),
    }),
  }));
  const tail = page.at(-1);
  return {
    attempts,
    snapshotAt,
    filterState: window.filterState,
    nextCursor: result.rows.length > window.limit && tail
      ? { snapshotAt, beforeUpdatedAt: new Date(tail.updated_at).toISOString(), beforeAttemptId: tail.attempt_id }
      : null,
    redacted: true as const,
    truth: buildExecutionTruth({
      commandRef: "sectorTemplateSetup.guidance.recent",
      attempted: page.length > 0,
      simulation: true,
    }),
  };
}
