import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";

import { getDb } from "./db";
import {
  createSmartCaptureMultipartUploadService,
  SMART_CAPTURE_MULTIPART_PART_SIZE,
  type MultipartStorageAdapter,
  type MultipartStoragePart,
} from "./smartCaptureMultipartUpload";

const describeDb = process.env.DATABASE_URL ? describe : describe.skip;
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

describeDb("SMART_CAPTURE_MULTIPART — live PostgreSQL", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `scm-a-${suffix}`.slice(0, 63);
  const tenantB = `scm-b-${suffix}`.slice(0, 63);
  const captureSessionId = randomUUID();
  const zoneId = randomUUID();
  const taskId = randomUUID();
  const uploads = new Map<string, MultipartStoragePart[]>();
  const uploadKeys = new Map<string, string>();
  const completedUploads = new Set<string>();
  const completeCalls: string[] = [];
  const aborted: string[] = [];
  const presignRequestedTtls: number[] = [];
  let failAfterCompleteOnce = false;
  let completedVerifyFailuresRemaining = 0;
  let db: Database | null = null;

  const fakeStorage: MultipartStorageAdapter = {
    async begin(input) {
      const providerUploadId = randomUUID();
      uploads.set(providerUploadId, []);
      const key = `${input.key}_multipart.jpg`;
      uploadKeys.set(providerUploadId, key);
      return { key, providerUploadId };
    },
    async presignPart(input) {
      presignRequestedTtls.push(input.expiresInSeconds);
      return {
        uploadUrl: `https://storage.invalid/${input.providerUploadId}/${input.partNumber}`,
        expiresInSeconds: input.expiresInSeconds,
      };
    },
    async listParts(input) {
      if (completedUploads.has(input.providerUploadId)) return [];
      return uploads.get(input.providerUploadId) ?? [];
    },
    async complete(input) {
      completeCalls.push(input.providerUploadId);
      completedUploads.add(input.providerUploadId);
      if (failAfterCompleteOnce) {
        failAfterCompleteOnce = false;
        completedVerifyFailuresRemaining = 1;
        throw new Error("SIMULATED_RESPONSE_LOSS_AFTER_PROVIDER_COMPLETE");
      }
    },
    async abort(input) {
      aborted.push(input.providerUploadId);
    },
    async verify(input) {
      const providerUploadId = [...uploads.keys()].find(
        id => completedUploads.has(id) && uploadKeys.get(id) === input.key,
      );
      if (!providerUploadId) throw new Error("OBJECT_NOT_COMPLETED");
      if (completedVerifyFailuresRemaining > 0) {
        completedVerifyFailuresRemaining -= 1;
        throw new Error("SIMULATED_VERIFY_OUTAGE");
      }
      return {
        contentType: "image/jpeg",
        size: input.expectedSize,
      };
    },
  };
  const service = createSmartCaptureMultipartUploadService(fakeStorage);

  const database = (): Database => {
    if (!db) throw new Error("PostgreSQL fixture is not initialized");
    return db;
  };

  beforeAll(async () => {
    db = await getDb();
    if (!db) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");
    await database().execute(sql`
      INSERT INTO tenants (id, name, plan, is_active)
      VALUES
        (${tenantA}, 'Multipart A', 'starter', true),
        (${tenantB}, 'Multipart B', 'starter', true)
    `);
    await database().execute(sql`
      INSERT INTO smart_capture_sessions (
        session_id, tenant_id, title, target_type, status, capture_plan,
        required_count, completed_count, completion_percent, created_by_user_id
      )
      VALUES (
        ${captureSessionId}::uuid, ${tenantA}, 'Synthetic multipart session',
        'site', 'IN_PROGRESS', '[]'::jsonb, 1, 0, 0, 1
      )
    `);
    await database().execute(sql`
      INSERT INTO smart_capture_zones (
        zone_id, tenant_id, session_id, floor_no, zone_type, name_ar,
        indoor, criticality, requires_dimensions
      )
      VALUES (
        ${zoneId}::uuid, ${tenantA}, ${captureSessionId}::uuid, 0,
        'site', 'Synthetic zone', false, 'NORMAL', false
      )
    `);
    await database().execute(sql`
      INSERT INTO smart_capture_spatial_tasks (
        task_id, tenant_id, session_id, zone_id, task_key, category,
        label_ar, instruction_ar, required
      )
      VALUES (
        ${taskId}::uuid, ${tenantA}, ${captureSessionId}::uuid,
        ${zoneId}::uuid, 'overview', 'OVERVIEW',
        'Synthetic task', 'Synthetic instruction', true
      )
    `);
  });

  afterAll(async () => {
    if (!db) return;
    await database().execute(sql`
      DELETE FROM smart_capture_upload_sessions
      WHERE tenant_id IN (${tenantA}, ${tenantB})
    `);
    await database().execute(sql`
      DELETE FROM smart_capture_spatial_tasks
      WHERE tenant_id IN (${tenantA}, ${tenantB})
    `);
    await database().execute(sql`
      DELETE FROM smart_capture_zones
      WHERE tenant_id IN (${tenantA}, ${tenantB})
    `);
    await database().execute(sql`
      DELETE FROM smart_capture_sessions
      WHERE tenant_id IN (${tenantA}, ${tenantB})
    `);
    await database().execute(sql`
      DELETE FROM tenants WHERE id IN (${tenantA}, ${tenantB})
    `);
  });

  it("binds a durable session to tenant, actor, task and tenant storage prefix", async () => {
    const opened = await service.begin({
      tenantId: tenantA,
      userId: 101,
      captureSessionId,
      zoneId,
      taskId,
      contentType: "image/jpeg",
      contentLength: SMART_CAPTURE_MULTIPART_PART_SIZE + 7,
    });
    expect(opened.totalParts).toBe(2);
    expect(opened.storageKey).toMatch(
      new RegExp(`^tenants/${tenantA}/smart-capture/`),
    );
    expect(opened.storageKey).toContain(opened.uploadSessionId);
    const row = await database().execute(sql`
      SELECT tenant_id, created_by_user_id, task_id, provider_upload_id, status
      FROM smart_capture_upload_sessions
      WHERE upload_session_id = ${opened.uploadSessionId}::uuid
    `);
    expect(row.rows[0]).toMatchObject({
      tenant_id: tenantA,
      created_by_user_id: 101,
      task_id: taskId,
      status: "CREATED",
    });
    expect(String((row.rows[0] as any).provider_upload_id)).not.toBe("");
  });

  it("requires the opaque checkpoint id instead of implicitly resuming by mutable metadata", async () => {
    const row = await database().execute(sql`
      SELECT upload_session_id
      FROM smart_capture_upload_sessions
      WHERE tenant_id = ${tenantA} AND created_by_user_id = 101
      LIMIT 1
    `);
    const uploadSessionId = String((row.rows[0] as any).upload_session_id);

    await expect(
      service.begin({
        tenantId: tenantA,
        userId: 101,
        captureSessionId,
        zoneId,
        taskId,
        contentType: "image/jpeg",
        contentLength: SMART_CAPTURE_MULTIPART_PART_SIZE + 7,
      }),
    ).rejects.toThrow("SMART_CAPTURE_UPLOAD_ACTIVE_REQUIRES_CHECKPOINT_RESUME");

    await expect(
      service.resume({ tenantId: tenantA, userId: 101, uploadSessionId }),
    ).resolves.toMatchObject({ uploadSessionId });
  });

  it("resumes by listing provider parts and never reissues a completed part", async () => {
    const row = await database().execute(sql`
      SELECT upload_session_id, provider_upload_id
      FROM smart_capture_upload_sessions
      WHERE tenant_id = ${tenantA} AND created_by_user_id = 101
      LIMIT 1
    `);
    const current = row.rows[0] as any;
    uploads.set(String(current.provider_upload_id), [
      {
        partNumber: 1,
        eTag: "etag-1",
        size: SMART_CAPTURE_MULTIPART_PART_SIZE,
      },
    ]);
    const resumed = await service.resume({
      tenantId: tenantA,
      userId: 101,
      uploadSessionId: String(current.upload_session_id),
    });
    expect(resumed.uploadedParts.map(part => part.partNumber)).toEqual([1]);
    expect(resumed.uploadedBytes).toBe(SMART_CAPTURE_MULTIPART_PART_SIZE);
  });

  it("does not reveal an upload across tenant or actor boundaries", async () => {
    const row = await database().execute(sql`
      SELECT upload_session_id
      FROM smart_capture_upload_sessions
      WHERE tenant_id = ${tenantA} AND created_by_user_id = 101
      LIMIT 1
    `);
    const uploadSessionId = String((row.rows[0] as any).upload_session_id);
    await expect(
      service.resume({ tenantId: tenantB, userId: 101, uploadSessionId }),
    ).rejects.toThrow("SMART_CAPTURE_UPLOAD_SESSION_NOT_FOUND");
    await expect(
      service.resume({ tenantId: tenantA, userId: 102, uploadSessionId }),
    ).rejects.toThrow("SMART_CAPTURE_UPLOAD_SESSION_NOT_FOUND");
  });

  it("never signs a part beyond the remaining server-side session lifetime", async () => {
    const opened = await service.begin({
      tenantId: tenantA,
      userId: 105,
      captureSessionId,
      zoneId,
      taskId,
      contentType: "image/jpeg",
      contentLength: 1024,
    });
    await database().execute(sql`
      UPDATE smart_capture_upload_sessions
      SET expires_at = now() + interval '45 seconds'
      WHERE upload_session_id = ${opened.uploadSessionId}::uuid
    `);
    const signed = await service.presignPart({
      tenantId: tenantA,
      userId: 105,
      uploadSessionId: opened.uploadSessionId,
      partNumber: 1,
    });
    const requestedTtl = presignRequestedTtls.at(-1);
    expect(requestedTtl).toBeDefined();
    expect(requestedTtl).toBeGreaterThan(0);
    expect(requestedTtl).toBeLessThanOrEqual(45);
    expect(signed.expiresInSeconds).toBe(requestedTtl);
  });

  it("allows only one concurrent finalizer", async () => {
    const row = await database().execute(sql`
      SELECT upload_session_id, provider_upload_id
      FROM smart_capture_upload_sessions
      WHERE tenant_id = ${tenantA} AND created_by_user_id = 101
      LIMIT 1
    `);
    const current = row.rows[0] as any;
    uploads.set(String(current.provider_upload_id), [
      {
        partNumber: 1,
        eTag: "etag-1",
        size: SMART_CAPTURE_MULTIPART_PART_SIZE,
      },
      { partNumber: 2, eTag: "etag-2", size: 7 },
    ]);
    const results = await Promise.allSettled([
      service.complete({
        tenantId: tenantA,
        userId: 101,
        uploadSessionId: String(current.upload_session_id),
      }),
      service.complete({
        tenantId: tenantA,
        userId: 101,
        uploadSessionId: String(current.upload_session_id),
      }),
    ]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
  });

  it("recovers an expired FINALIZING session after the provider committed but its response was lost", async () => {
    const opened = await service.begin({
      tenantId: tenantA,
      userId: 104,
      captureSessionId,
      zoneId,
      taskId,
      contentType: "image/jpeg",
      contentLength: SMART_CAPTURE_MULTIPART_PART_SIZE + 11,
    });
    const row = await database().execute(sql`
      SELECT provider_upload_id
      FROM smart_capture_upload_sessions
      WHERE upload_session_id = ${opened.uploadSessionId}::uuid
    `);
    const providerUploadId = String((row.rows[0] as any).provider_upload_id);
    uploads.set(providerUploadId, [
      {
        partNumber: 1,
        eTag: "recover-etag-1",
        size: SMART_CAPTURE_MULTIPART_PART_SIZE,
      },
      { partNumber: 2, eTag: "recover-etag-2", size: 11 },
    ]);
    failAfterCompleteOnce = true;
    await expect(
      service.complete({
        tenantId: tenantA,
        userId: 104,
        uploadSessionId: opened.uploadSessionId,
      }),
    ).rejects.toThrow("SIMULATED_RESPONSE_LOSS_AFTER_PROVIDER_COMPLETE");
    await database().execute(sql`
      UPDATE smart_capture_upload_sessions
      SET updated_at = now() - interval '1 minute',
          expires_at = now() - interval '1 second'
      WHERE upload_session_id = ${opened.uploadSessionId}::uuid
        AND status = 'FINALIZING'
    `);

    await expect(
      service.resume({
        tenantId: tenantA,
        userId: 104,
        uploadSessionId: opened.uploadSessionId,
      }),
    ).resolves.toMatchObject({ status: "COMPLETED" });
    expect(completeCalls.filter(id => id === providerUploadId)).toHaveLength(1);
    const recovered = await database().execute(sql`
      SELECT status, completed_at
      FROM smart_capture_upload_sessions
      WHERE upload_session_id = ${opened.uploadSessionId}::uuid
    `);
    expect(recovered.rows[0]).toMatchObject({ status: "COMPLETED" });
    expect((recovered.rows[0] as any).completed_at).not.toBeNull();
  });

  it("expires stale sessions, aborts provider state and clears pending task data", async () => {
    const opened = await service.begin({
      tenantId: tenantA,
      userId: 103,
      captureSessionId,
      zoneId,
      taskId,
      contentType: "image/jpeg",
      contentLength: 1024,
    });
    await database().execute(sql`
      UPDATE smart_capture_upload_sessions
      SET expires_at = now() - interval '1 minute'
      WHERE upload_session_id = ${opened.uploadSessionId}::uuid
    `);
    await expect(
      service.resume({
        tenantId: tenantA,
        userId: 103,
        uploadSessionId: opened.uploadSessionId,
      }),
    ).rejects.toThrow("SMART_CAPTURE_UPLOAD_SESSION_EXPIRED");
    const status = await database().execute(sql`
      SELECT status
      FROM smart_capture_upload_sessions
      WHERE upload_session_id = ${opened.uploadSessionId}::uuid
    `);
    expect((status.rows[0] as any).status).toBe("EXPIRED");
    expect(aborted).toContainEqual(expect.any(String));
  });
});


