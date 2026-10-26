import { sql } from "drizzle-orm";
import { getDb } from "../db";
import {
  buildServerLocalExportReviewPayload,
  classifyServerLocalExportReviewReplay,
  toServerLocalExportReviewReceipt,
  type LocalProductVideoReviewDecision,
  type LocalProductVideoReviewReason,
} from "../../shared/content-local-export-review";

type RowResult = { rows?: unknown[] };
type EventRow = { event_id: string | number | bigint; payload_json: unknown; created_at: string | Date };

function first<T>(result: RowResult): T | null {
  return (result.rows?.[0] as T | undefined) ?? null;
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("CONTENT_LOCAL_EXPORT_REVIEW_DATABASE_UNAVAILABLE");
  return db;
}

type ReviewInput = {
  tenantId: string;
  jobId: string;
  actorId: string;
  packageRequestSha256: string;
  videoSha256: string;
  localReviewReceiptSha256: string;
  decision: LocalProductVideoReviewDecision;
  reasonCode: LocalProductVideoReviewReason;
};

export async function recordContentLocalExportReview(input: ReviewInput) {
  const payload = buildServerLocalExportReviewPayload(input);
  const db = await requireDb();
  return db.transaction(async tx => {
    const job = first<{ status: string; current_stage: string | null }>(await tx.execute(sql`
      SELECT status, current_stage
      FROM content_jobs
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
      FOR UPDATE
    `));
    if (!job) throw new Error("CONTENT_LOCAL_EXPORT_REVIEW_JOB_NOT_FOUND");
    if (job.status !== "REVIEW_REQUIRED" || job.current_stage !== "REVIEW") {
      throw new Error("CONTENT_LOCAL_EXPORT_REVIEW_JOB_NOT_READY");
    }
    const existing = first<EventRow>(await tx.execute(sql`
      SELECT event_id, payload_json, created_at
      FROM content_job_events
      WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
        AND event_type = 'LOCAL_EXPORT_REVIEW_DECIDED'
      ORDER BY event_id ASC
      LIMIT 1
    `));
    if (existing) {
      const replay = classifyServerLocalExportReviewReplay(existing.payload_json, payload);
      return toServerLocalExportReviewReceipt(replay, existing.event_id, existing.created_at, true);
    }
    const inserted = first<EventRow>(await tx.execute(sql`
      INSERT INTO content_job_events (tenant_id, job_id, event_type, stage_id, payload_json)
      VALUES (
        ${input.tenantId}, ${input.jobId}, 'LOCAL_EXPORT_REVIEW_DECIDED', 'REVIEW',
        ${JSON.stringify(payload)}::jsonb
      )
      RETURNING event_id, payload_json, created_at
    `));
    if (!inserted) throw new Error("CONTENT_LOCAL_EXPORT_REVIEW_WRITE_FAILED");
    return toServerLocalExportReviewReceipt(payload, inserted.event_id, inserted.created_at, false);
  });
}

export async function readContentLocalExportReview(input: { tenantId: string; jobId: string }) {
  const db = await requireDb();
  const job = first(await db.execute(sql`
    SELECT job_id FROM content_jobs
    WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
  `));
  if (!job) throw new Error("CONTENT_LOCAL_EXPORT_REVIEW_JOB_NOT_FOUND");
  const event = first<EventRow>(await db.execute(sql`
    SELECT event_id, payload_json, created_at
    FROM content_job_events
    WHERE tenant_id = ${input.tenantId} AND job_id = ${input.jobId}
      AND event_type = 'LOCAL_EXPORT_REVIEW_DECIDED'
    ORDER BY event_id ASC
    LIMIT 1
  `));
  if (!event) return null;
  const payload = buildServerLocalExportReviewPayload(event.payload_json as ReviewInput);
  return toServerLocalExportReviewReceipt(payload, event.event_id, event.created_at, true);
}
