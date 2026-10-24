import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import {
  approveContentJobForPublish,
  claimContentJob,
  createOrResumeContentJob,
  finishContentStage,
  heartbeatContentJob,
  startContentStage,
} from "./contentJobStore";
import type { ContentPipelineStageId } from "../../shared/content-production";

const describeDb = process.env.DATABASE_URL ? describe.sequential : describe.skip;

function sha(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

describeDb("CP-03 content jobs — live disposable PostgreSQL", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `cp03-a-${suffix}`.slice(0, 63);
  const tenantB = `cp03-b-${suffix}`.slice(0, 63);
  const idempotencyKey = `product-video-${suffix}`;
  const pipelineSha256 = sha("FAST_CONTENT_PIPELINE:v1");
  const requestSha256 = sha("synthetic-product-a");
  const inputHashes = new Map<ContentPipelineStageId, string>();
  let jobA = "";
  let jobB = "";
  let leaseToken = "";

  const database = async () => {
    const db = await getDb();
    if (!db) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");
    return db;
  };

  const start = async (stageId: ContentPipelineStageId) => {
    const inputSha256 = sha(`input:${stageId}`);
    inputHashes.set(stageId, inputSha256);
    return startContentStage({
      tenantId: tenantA,
      jobId: jobA,
      leaseToken,
      stageId,
      idempotencyKey: `stage-${stageId.toLowerCase()}`,
      inputSha256,
    });
  };

  const finish = async (stageId: ContentPipelineStageId, attempt = 1) =>
    finishContentStage({
      tenantId: tenantA,
      jobId: jobA,
      leaseToken,
      stageId,
      attempt,
      status: "SUCCEEDED",
      output: { synthetic: true, stageId },
      costMicros: 10,
    });

  it("creates two tenant fixtures in the existing PostgreSQL schema", async () => {
    const db = await database();
    await db.execute(sql`
      INSERT INTO tenants (id, name, plan, is_active)
      VALUES (${tenantA}, 'CP03 synthetic tenant A', 'starter', true),
             (${tenantB}, 'CP03 synthetic tenant B', 'starter', true)
    `);
    const rows = await db.execute(sql`
      SELECT id FROM tenants WHERE id IN (${tenantA}, ${tenantB}) ORDER BY id
    `);
    expect(rows.rows).toHaveLength(2);
  });

  it("replays the same tenant request, conflicts on changed input, and isolates a second tenant", async () => {
    const created = await createOrResumeContentJob({
      tenantId: tenantA,
      idempotencyKey,
      requestSha256,
      pipelineSha256,
      payload: { product: "synthetic-a", imagesAuthorized: true },
    });
    jobA = created.job!.job_id;
    expect(created.replayed).toBe(false);

    const replay = await createOrResumeContentJob({
      tenantId: tenantA,
      idempotencyKey,
      requestSha256,
      pipelineSha256,
      payload: { product: "synthetic-a", imagesAuthorized: true },
    });
    expect(replay.replayed).toBe(true);
    expect(replay.job!.job_id).toBe(jobA);

    await expect(createOrResumeContentJob({
      tenantId: tenantA,
      idempotencyKey,
      requestSha256: sha("changed-request"),
      pipelineSha256,
      payload: { product: "changed" },
    })).rejects.toThrow("CONTENT_JOB_IDEMPOTENCY_CONFLICT");

    const secondTenant = await createOrResumeContentJob({
      tenantId: tenantB,
      idempotencyKey,
      requestSha256,
      pipelineSha256,
      payload: { product: "synthetic-b", imagesAuthorized: true },
    });
    jobB = secondTenant.job!.job_id;
    expect(jobB).not.toBe(jobA);

    const db = await database();
    const counts = await db.execute(sql`
      SELECT tenant_id, count(*)::integer AS count
      FROM content_jobs WHERE idempotency_key = ${idempotencyKey}
      GROUP BY tenant_id ORDER BY tenant_id
    `);
    expect(counts.rows).toEqual([
      { tenant_id: tenantA, count: 1 },
      { tenant_id: tenantB, count: 1 },
    ]);
  });

  it("rejects foreign claims, active-lease theft and incorrect heartbeat tokens", async () => {
    await expect(claimContentJob({
      tenantId: tenantB, jobId: jobA, workerId: "foreign-worker", leaseSeconds: 60,
    })).rejects.toThrow("CONTENT_JOB_NOT_CLAIMABLE");

    const claimed = await claimContentJob({
      tenantId: tenantA, jobId: jobA, workerId: "worker-a", leaseSeconds: 60,
    });
    leaseToken = claimed.lease_token!;
    expect(leaseToken).toBeTruthy();

    await expect(claimContentJob({
      tenantId: tenantA, jobId: jobA, workerId: "worker-b", leaseSeconds: 60,
    })).rejects.toThrow("CONTENT_JOB_NOT_CLAIMABLE");
    await expect(heartbeatContentJob({
      tenantId: tenantA, jobId: jobA, leaseToken: "00000000-0000-4000-8000-000000000000", leaseSeconds: 60,
    })).rejects.toThrow("CONTENT_JOB_HEARTBEAT_REJECTED");
    await expect(heartbeatContentJob({
      tenantId: tenantA, jobId: jobA, leaseToken, leaseSeconds: 60,
    })).resolves.toEqual({ accepted: true });
  });

  it("enforces stage dependencies and stage-level idempotency", async () => {
    await expect(start("VIDEO_COMPOSE")).rejects.toThrow("CONTENT_STAGE_DEPENDENCY_NOT_READY");

    const brief = await start("BRIEF");
    expect(brief.replayed).toBe(false);
    const replay = await start("BRIEF");
    expect(replay.replayed).toBe(true);

    await expect(startContentStage({
      tenantId: tenantA,
      jobId: jobA,
      leaseToken,
      stageId: "BRIEF",
      idempotencyKey: "stage-brief",
      inputSha256: sha("changed-brief"),
    })).rejects.toThrow("CONTENT_STAGE_IDEMPOTENCY_CONFLICT");
    await finish("BRIEF");
  });

  it("reclaims an expired lease after a simulated worker restart", async () => {
    const db = await database();
    const previous = leaseToken;
    await db.execute(sql`
      UPDATE content_jobs SET lease_expires_at = NOW() - INTERVAL '1 second'
      WHERE tenant_id = ${tenantA} AND job_id = ${jobA}
    `);
    const reclaimed = await claimContentJob({
      tenantId: tenantA, jobId: jobA, workerId: "worker-restarted", leaseSeconds: 60,
    });
    leaseToken = reclaimed.lease_token!;
    expect(leaseToken).toBeTruthy();
    expect(leaseToken).not.toBe(previous);
    await expect(heartbeatContentJob({
      tenantId: tenantA, jobId: jobA, leaseToken: previous, leaseSeconds: 60,
    })).rejects.toThrow("CONTENT_JOB_HEARTBEAT_REJECTED");
  });

  it("persists both parallel legs and blocks composition until both succeed", async () => {
    await start("ARTICLE");
    await finish("ARTICLE");

    await start("CAMPAIGN_COPY");
    await start("SCRIPT_STORYBOARD");
    await finish("CAMPAIGN_COPY");
    await finish("SCRIPT_STORYBOARD");

    await start("VISUAL_ASSETS");
    await expect(start("VIDEO_COMPOSE")).rejects.toThrow("CONTENT_STAGE_DEPENDENCY_NOT_READY");
    await start("VOICE_CAPTIONS");
    await finish("VISUAL_ASSETS");
    await expect(start("VIDEO_COMPOSE")).rejects.toThrow("CONTENT_STAGE_DEPENDENCY_NOT_READY");
    await finish("VOICE_CAPTIONS");
    await expect(start("VIDEO_COMPOSE")).resolves.toMatchObject({ replayed: false });
    await finish("VIDEO_COMPOSE");
  });

  it("enters review-required state and clears the worker lease", async () => {
    await start("REVIEW");
    const result = await finish("REVIEW");
    expect(result.jobStatus).toBe("REVIEW_REQUIRED");

    const db = await database();
    const state = await db.execute(sql`
      SELECT status, lease_owner, lease_token, lease_expires_at
      FROM content_jobs WHERE tenant_id = ${tenantA} AND job_id = ${jobA}
    `);
    expect(state.rows[0]).toMatchObject({
      status: "REVIEW_REQUIRED", lease_owner: null, lease_token: null, lease_expires_at: null,
    });
    await expect(claimContentJob({
      tenantId: tenantA, jobId: jobA, workerId: "pre-approval", leaseSeconds: 60,
    })).rejects.toThrow("CONTENT_JOB_NOT_CLAIMABLE");
  });

  it("stores a replay-safe owner approval and rejects foreign or changed approval", async () => {
    await expect(approveContentJobForPublish({
      tenantId: tenantB, jobId: jobA, approvedBy: "owner-a", approvalReference: "review-receipt-1",
    })).rejects.toThrow("CONTENT_JOB_NOT_FOUND");

    const approved = await approveContentJobForPublish({
      tenantId: tenantA, jobId: jobA, approvedBy: "owner-a", approvalReference: "review-receipt-1",
    });
    expect(approved).toMatchObject({ approved: true, replayed: false });

    const replay = await approveContentJobForPublish({
      tenantId: tenantA, jobId: jobA, approvedBy: "owner-a", approvalReference: "review-receipt-1",
    });
    expect(replay).toMatchObject({ approved: true, replayed: true });

    await expect(approveContentJobForPublish({
      tenantId: tenantA, jobId: jobA, approvedBy: "owner-a", approvalReference: "changed-receipt",
    })).rejects.toThrow("CONTENT_JOB_APPROVAL_CONFLICT");
  });

  it("requires the stored approval, completes publish draft once, and preserves exact totals", async () => {
    const claimed = await claimContentJob({
      tenantId: tenantA, jobId: jobA, workerId: "publish-worker", leaseSeconds: 60,
    });
    leaseToken = claimed.lease_token!;
    await start("PUBLISH_DRAFT");
    const completed = await finish("PUBLISH_DRAFT");
    expect(completed.jobStatus).toBe("COMPLETED");

    const db = await database();
    const state = await db.execute(sql`
      SELECT status, cost_micros::integer AS cost_micros, approved_by,
             approval_reference, approved_at IS NOT NULL AS approved,
             lease_token, completed_at IS NOT NULL AS completed
      FROM content_jobs WHERE tenant_id = ${tenantA} AND job_id = ${jobA}
    `);
    expect(state.rows[0]).toMatchObject({
      status: "COMPLETED",
      cost_micros: 90,
      approved_by: "owner-a",
      approval_reference: "review-receipt-1",
      approved: true,
      completed: true,
      lease_token: null,
    });

    const stages = await db.execute(sql`
      SELECT count(*)::integer AS count, count(DISTINCT stage_id)::integer AS distinct_count
      FROM content_stage_runs WHERE tenant_id = ${tenantA} AND job_id = ${jobA}
    `);
    expect(stages.rows[0]).toEqual({ count: 9, distinct_count: 9 });
  });

  it("keeps the event ledger tenant-scoped and append-only", async () => {
    const db = await database();
    const events = await db.execute(sql`
      SELECT count(*)::integer AS count
      FROM content_job_events WHERE tenant_id = ${tenantA} AND job_id = ${jobA}
    `);
    expect(events.rows[0]).toEqual({ count: 20 });

    const foreignRead = await db.execute(sql`
      SELECT count(*)::integer AS count
      FROM content_job_events WHERE tenant_id = ${tenantB} AND job_id = ${jobA}
    `);
    expect(foreignRead.rows[0]).toEqual({ count: 0 });

    await expect(db.execute(sql`
      UPDATE content_job_events SET event_type = 'MUTATED'
      WHERE tenant_id = ${tenantA} AND job_id = ${jobA}
    `)).rejects.toThrow();
  });

  it("leaves the second tenant job independent and unclaimed", async () => {
    const db = await database();
    const state = await db.execute(sql`
      SELECT status, lease_token, cost_micros::integer AS cost_micros
      FROM content_jobs WHERE tenant_id = ${tenantB} AND job_id = ${jobB}
    `);
    expect(state.rows[0]).toEqual({ status: "PENDING", lease_token: null, cost_micros: 0 });
  });
});
