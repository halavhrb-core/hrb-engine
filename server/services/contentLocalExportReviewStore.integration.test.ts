import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import {
  readContentLocalExportReview,
  recordContentLocalExportReview,
} from "./contentLocalExportReviewStore";

const describeDb = process.env.DATABASE_URL ? describe.sequential : describe.skip;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

describeDb("W05 server-authenticated local-export review — disposable PostgreSQL", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `w05-review-a-${suffix}`.slice(0, 63);
  const tenantB = `w05-review-b-${suffix}`.slice(0, 63);
  const jobA = randomUUID();
  const jobB = randomUUID();
  const decision = {
    actorId: "705",
    packageRequestSha256: hash("package-a"),
    videoSha256: hash("video-a"),
    localReviewReceiptSha256: hash("local-review-a"),
    decision: "APPROVE_LOCAL_EXPORT" as const,
    reasonCode: "CONTENT_RIGHTS_VERIFIED" as const,
  };

  const database = async () => {
    const db = await getDb();
    if (!db) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");
    return db;
  };

  it("creates isolated review-ready fixtures without provider or publication calls", async () => {
    const db = await database();
    await db.execute(sql`
      INSERT INTO tenants (id, name, plan, is_active)
      VALUES (${tenantA}, 'W05 review tenant A', 'starter', true),
             (${tenantB}, 'W05 review tenant B', 'starter', true)
    `);
    await db.execute(sql`
      INSERT INTO content_jobs (
        job_id, tenant_id, idempotency_key, request_sha256, pipeline_sha256,
        status, current_stage, input_json
      ) VALUES
        (${jobA}, ${tenantA}, ${`review-a-${suffix}`}, ${hash("job-a")}, ${hash("pipeline")}, 'REVIEW_REQUIRED', 'REVIEW', '{}'::jsonb),
        (${jobB}, ${tenantB}, ${`review-b-${suffix}`}, ${hash("job-b")}, ${hash("pipeline")}, 'REVIEW_REQUIRED', 'REVIEW', '{}'::jsonb)
    `);
  });

  it("serializes concurrent identical decisions into one immutable event", async () => {
    const attempts = await Promise.all(Array.from({ length: 6 }, () =>
      recordContentLocalExportReview({ tenantId: tenantA, jobId: jobA, ...decision }),
    ));
    expect(attempts.filter(item => !item.replayed)).toHaveLength(1);
    expect(attempts.filter(item => item.replayed)).toHaveLength(5);
    expect(attempts.every(item => item.publishState === "NOT_PUBLISHED")).toBe(true);
    const db = await database();
    const events = await db.execute(sql`
      SELECT count(*)::integer AS count
      FROM content_job_events
      WHERE tenant_id = ${tenantA} AND job_id = ${jobA}
        AND event_type = 'LOCAL_EXPORT_REVIEW_DECIDED'
    `);
    expect(events.rows[0]).toEqual({ count: 1 });
  });

  it("rejects foreign tenant read/write and a changed terminal decision", async () => {
    await expect(recordContentLocalExportReview({ tenantId: tenantB, jobId: jobA, ...decision }))
      .rejects.toThrow("CONTENT_LOCAL_EXPORT_REVIEW_JOB_NOT_FOUND");
    await expect(readContentLocalExportReview({ tenantId: tenantB, jobId: jobA }))
      .rejects.toThrow("CONTENT_LOCAL_EXPORT_REVIEW_JOB_NOT_FOUND");
    await expect(recordContentLocalExportReview({
      tenantId: tenantA, jobId: jobA, ...decision,
      decision: "REQUEST_CHANGES", reasonCode: "COPY_CHANGE_REQUIRED",
    })).rejects.toThrow("CONTENT_LOCAL_EXPORT_REVIEW_CONFLICT");
  });

  it("reads back the bound receipt without enabling publish approval", async () => {
    const receipt = await readContentLocalExportReview({ tenantId: tenantA, jobId: jobA });
    expect(receipt).toMatchObject({
      authenticated: true,
      connectionState: "SERVER_RECORDED_LOCAL_REVIEW",
      reviewState: "APPROVED_LOCAL_EXPORT",
      exportState: "READY_FOR_MANUAL_LOCAL_EXPORT",
      publishState: "NOT_PUBLISHED",
      replayed: true,
    });
    const db = await database();
    const job = await db.execute(sql`
      SELECT status, current_stage, approved_by, approval_reference, approved_at
      FROM content_jobs WHERE tenant_id = ${tenantA} AND job_id = ${jobA}
    `);
    expect(job.rows[0]).toEqual({
      status: "REVIEW_REQUIRED", current_stage: "REVIEW",
      approved_by: null, approval_reference: null, approved_at: null,
    });
  });
});
