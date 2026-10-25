import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "../db";
import {
  abandonSectorGuidanceAttempt,
  completeSectorGuidanceAttempt,
  getSectorGuidanceAttempt,
  recordSectorGuidanceError,
  resumeSectorGuidanceAttempt,
  startSectorGuidanceAttempt,
  listRecentSectorGuidanceAttempts,
} from "./sectorGuidanceStore";

const describeDb = process.env.DATABASE_URL ? describe.sequential : describe.skip;

describeDb("W07 sector guidance — live disposable PostgreSQL", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `w07-a-${suffix}`.slice(0, 63);
  const tenantB = `w07-b-${suffix}`.slice(0, 63);
  const actor = `actor-${suffix}`;
  const idempotencyKey = `grocery-first-task-${suffix}`;
  let attemptId = "";

  const start = (tenantId: string, taskCode = "GROCERY_SCAN_TO_REORDER") => startSectorGuidanceAttempt({
    tenantId,
    actorOpenId: actor,
    guidanceId: "GROCERY_RETAIL",
    taskCode,
    idempotencyKey,
  });

  it("creates one first-task attempt and replays the exact request", async () => {
    const created = await start(tenantA);
    attemptId = created.attempt!.attempt_id;
    expect(created).toMatchObject({ replayed: false, attempt: { state: "STARTED", error_count: 0, resume_count: 0 } });
    const replay = await start(tenantA);
    expect(replay).toMatchObject({ replayed: true, attempt: { attempt_id: attemptId } });
  });

  it("rejects changed input under the same idempotency key", async () => {
    await expect(start(tenantA, "PARTS_SEARCH_TO_SERVICE_DRAFT")).rejects.toThrow(/TASK_MISMATCH|IDEMPOTENCY_CONFLICT/);
  });

  it("keeps the same key independent across two tenants", async () => {
    const second = await start(tenantB);
    expect(second.attempt!.attempt_id).not.toBe(attemptId);
    const db = await getDb();
    if (!db) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");
    const counts = await db.execute(sql`
      SELECT tenant_id,count(*)::integer AS count FROM tenant_sector_guidance_attempts
      WHERE idempotency_key=${idempotencyKey} GROUP BY tenant_id ORDER BY tenant_id
    `);
    expect(counts.rows).toEqual([{ tenant_id: tenantA, count: 1 }, { tenant_id: tenantB, count: 1 }]);
  });

  it("records one explicit resume and replays its operation key", async () => {
    const input = { tenantId: tenantA, actorOpenId: actor, attemptId, operationKey: "resume-after-reload-1" };
    expect((await resumeSectorGuidanceAttempt(input)).replayed).toBe(false);
    expect((await resumeSectorGuidanceAttempt(input)).replayed).toBe(true);
  });

  it("records one actual error and does not double count a retry", async () => {
    const input = { tenantId: tenantA, actorOpenId: actor, attemptId, operationKey: "error-invalid-scan-1", errorCode: "INVALID_SCAN" };
    expect((await recordSectorGuidanceError(input)).attempt!.error_count).toBe(1);
    expect((await recordSectorGuidanceError(input)).attempt!.error_count).toBe(1);
  });

  it("records completion and reads measured duration, errors and resume success", async () => {
    await completeSectorGuidanceAttempt({ tenantId: tenantA, actorOpenId: actor, attemptId, operationKey: "complete-1" });
    const result = await getSectorGuidanceAttempt({ tenantId: tenantA, actorOpenId: actor, attemptId });
    expect(result.metrics).toMatchObject({ completed: true, errorCount: 1, resumeCount: 1, resumeSucceeded: true });
    expect(result.metrics.durationMs).toBeGreaterThanOrEqual(0);
    expect(result.events.map((event: any) => event.event_type)).toEqual([
      "ATTEMPT_STARTED", "ATTEMPT_RESUMED", "ERROR_RECORDED", "ATTEMPT_COMPLETED",
    ]);
  });

  it("blocks foreign tenant readback and actor access", async () => {
    await expect(getSectorGuidanceAttempt({ tenantId: tenantB, actorOpenId: actor, attemptId })).rejects.toThrow("NOT_FOUND");
    await expect(getSectorGuidanceAttempt({ tenantId: tenantA, actorOpenId: "foreign-actor", attemptId })).rejects.toThrow("ACTOR_FORBIDDEN");
  });

  it("records fixed-code abandonment once and keeps it terminal", async () => {
    const created = await startSectorGuidanceAttempt({
      tenantId: tenantA,
      actorOpenId: actor,
      guidanceId: "PARTS_WORKSHOP",
      taskCode: "PARTS_SEARCH_TO_SERVICE_DRAFT",
      idempotencyKey: `parts-stop-${suffix}`,
    });
    const stoppedId = created.attempt!.attempt_id;
    const stop = { tenantId: tenantA, actorOpenId: actor, attemptId: stoppedId, operationKey: "stop-missing-input-1", reasonCode: "MISSING_INPUT" as const };
    expect(await abandonSectorGuidanceAttempt(stop)).toMatchObject({ replayed: false, attempt: { state: "ABANDONED" } });
    expect(await abandonSectorGuidanceAttempt(stop)).toMatchObject({ replayed: true, attempt: { state: "ABANDONED" } });
    await expect(resumeSectorGuidanceAttempt({ ...stop, operationKey: "resume-after-stop" })).rejects.toThrow("ATTEMPT_ABANDONED");
    await expect(completeSectorGuidanceAttempt({ ...stop, operationKey: "complete-after-stop" })).rejects.toThrow("ATTEMPT_ABANDONED");
    const readback = await getSectorGuidanceAttempt({ tenantId: tenantA, actorOpenId: actor, attemptId: stoppedId });
    expect(readback.metrics).toMatchObject({ completed: false, abandoned: true, durationMs: null, resumeSucceeded: null });
    expect(readback.events.at(-1)).toMatchObject({ event_type: "ATTEMPT_ABANDONED", error_code: "MISSING_INPUT" });
  });

  it("lists recent attempts for the signed actor with stable non-overlapping pages", async () => {
    const active = await startSectorGuidanceAttempt({
      tenantId: tenantA,
      actorOpenId: actor,
      guidanceId: "EXISTING_ECOMMERCE",
      taskCode: "ECOMMERCE_PRODUCT_TO_VIDEO_DRAFT",
      idempotencyKey: `active-actor-${suffix}`,
    });
    await startSectorGuidanceAttempt({
      tenantId: tenantA,
      actorOpenId: "other-actor",
      guidanceId: "EXISTING_ECOMMERCE",
      taskCode: "ECOMMERCE_PRODUCT_TO_VIDEO_DRAFT",
      idempotencyKey: `other-actor-${suffix}`,
    });
    const firstPage = await listRecentSectorGuidanceAttempts({ tenantId: tenantA, actorOpenId: actor, limit: 2 });
    expect(firstPage.redacted).toBe(true);
    expect(firstPage.attempts).toHaveLength(2);
    expect(firstPage.nextCursor).toBeTruthy();
    expect(firstPage.nextCursor!.snapshotAt).toBe(firstPage.snapshotAt);
    expect(firstPage.attempts.every((item: any) => !item.tenant_id && !item.actor_open_id && !item.idempotency_key && !item.request_sha256)).toBe(true);
    const stopped = firstPage.attempts.find((item: any) => item.state === "ABANDONED");
    expect(stopped).toMatchObject({ stopReasonCode: "MISSING_INPUT", nextAction: "START_NEW" });
    expect(firstPage.attempts.find((item: any) => item.attempt_id === active.attempt!.attempt_id)).toMatchObject({ nextAction: "RESUME" });
    await resumeSectorGuidanceAttempt({
      tenantId: tenantA, actorOpenId: actor, attemptId: active.attempt!.attempt_id, operationKey: "resume-after-page-1",
    });
    const secondPage = await listRecentSectorGuidanceAttempts({
      tenantId: tenantA, actorOpenId: actor, limit: 2, ...firstPage.nextCursor!,
    });
    expect(new Set([
      ...firstPage.attempts.map((item: any) => item.attempt_id),
      ...secondPage.attempts.map((item: any) => item.attempt_id),
    ]).size).toBe(firstPage.attempts.length + secondPage.attempts.length);
    const activeOnly = await listRecentSectorGuidanceAttempts({
      tenantId: tenantA, actorOpenId: actor, limit: 20, filterState: "STARTED",
    });
    expect(activeOnly.attempts.map((item: any) => item.state)).toEqual(["STARTED"]);
    const other = await listRecentSectorGuidanceAttempts({ tenantId: tenantA, actorOpenId: "other-actor", limit: 20 });
    expect(other.attempts).toHaveLength(1);
    expect(other.attempts[0].guidance_id).toBe("EXISTING_ECOMMERCE");
  });

  it("keeps the event evidence append-only", async () => {
    const db = await getDb();
    if (!db) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");
    await expect(db.execute(sql`
      UPDATE tenant_sector_guidance_events SET error_code='MUTATED'
      WHERE tenant_id=${tenantA} AND attempt_id=${attemptId}::uuid
    `)).rejects.toThrow("TENANT_SECTOR_GUIDANCE_EVENTS_ARE_APPEND_ONLY");
  });
});
