import crypto from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";

import { getDb } from "./db";
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  createPresignedMultipartPart,
  listMultipartUploadParts,
  verifyStoredObject,
} from "./storage";
import { buildSmartCaptureMultipartStorageKey } from "./smartCaptureMultipartStorageKey";
import {
  smartCaptureMultipartPartUrlTtlSeconds,
} from "./smartCaptureMultipartTtl";

export const SMART_CAPTURE_MULTIPART_PART_SIZE = 5 * 1024 * 1024;
export const SMART_CAPTURE_MULTIPART_MAX_BYTES = 8 * 1024 * 1024;
export const SMART_CAPTURE_MULTIPART_TTL_HOURS = 24;
export const SMART_CAPTURE_MULTIPART_FINALIZE_RECOVERY_SECONDS = 30;

const SAFE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ACTIVE_STATUSES = ["CREATED", "UPLOADING"] as const;
// FINALIZING is deliberately excluded: the provider may already have committed
// the object while its response was lost. It must be reconciled, never blindly
// expired or aborted, even after the nominal upload TTL.
const EXPIRABLE_STATUSES = ["CREATED", "UPLOADING", "ABORTING"] as const;

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type MultipartStoragePart = {
  partNumber: number;
  eTag: string;
  size: number;
};

export type MultipartStorageAdapter = {
  begin(input: { key: string; contentType: string }): Promise<{
    key: string;
    providerUploadId: string;
  }>;
  presignPart(input: {
    key: string;
    providerUploadId: string;
    partNumber: number;
    expiresInSeconds: number;
  }): Promise<{ uploadUrl: string; expiresInSeconds: number }>;
  listParts(input: {
    key: string;
    providerUploadId: string;
  }): Promise<MultipartStoragePart[]>;
  complete(input: {
    key: string;
    providerUploadId: string;
    parts: Array<{ partNumber: number; eTag: string }>;
  }): Promise<void>;
  abort(input: { key: string; providerUploadId: string }): Promise<void>;
  verify(input: {
    key: string;
    expectedContentType: string;
    expectedSize: number;
  }): Promise<{ contentType: string | null; size: number | null }>;
};

const defaultStorage: MultipartStorageAdapter = {
  async begin(input) {
    const created = await createMultipartUpload(input);
    return {
      key: created.key,
      providerUploadId: created.providerUploadId,
    };
  },
  presignPart: createPresignedMultipartPart,
  listParts: listMultipartUploadParts,
  complete: completeMultipartUpload,
  abort: abortMultipartUpload,
  verify(input) {
    return verifyStoredObject({
      key: input.key,
      expectedContentType: input.expectedContentType,
      expectedSize: input.expectedSize,
      sizeToleranceBytes: 0,
    });
  },
};

type UploadRow = {
  upload_session_id: string;
  tenant_id: string;
  capture_session_id: string;
  zone_id: string;
  task_id: string;
  created_by_user_id: number;
  provider_upload_id: string;
  storage_key: string;
  content_type: string;
  declared_size_bytes: number;
  part_size_bytes: number;
  total_parts: number;
  status: string;
  expires_at: Date | string;
  updated_at: Date | string;
};

function uploadError(
  code: "BAD_REQUEST" | "NOT_FOUND" | "PRECONDITION_FAILED" | "CONFLICT",
  message: string,
): never {
  throw new TRPCError({ code, message });
}

async function requireDb(): Promise<Database> {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "DATABASE_UNAVAILABLE",
    });
  }
  return db;
}

function expectedPartSize(row: UploadRow, partNumber: number): number {
  if (partNumber < row.total_parts) return row.part_size_bytes;
  return (
    row.declared_size_bytes -
    row.part_size_bytes * (row.total_parts - 1)
  );
}

function validateCompletedParts(
  row: UploadRow,
  parts: MultipartStoragePart[],
): MultipartStoragePart[] {
  const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
  if (sorted.length !== row.total_parts) {
    uploadError("PRECONDITION_FAILED", "SMART_CAPTURE_UPLOAD_PARTS_INCOMPLETE");
  }
  for (let index = 0; index < sorted.length; index += 1) {
    const part = sorted[index];
    const expectedPartNumber = index + 1;
    if (
      part.partNumber !== expectedPartNumber ||
      !part.eTag ||
      part.size !== expectedPartSize(row, expectedPartNumber)
    ) {
      uploadError(
        "PRECONDITION_FAILED",
        "SMART_CAPTURE_UPLOAD_PART_MANIFEST_INVALID",
      );
    }
  }
  return sorted;
}

export function createSmartCaptureMultipartUploadService(
  storage: MultipartStorageAdapter = defaultStorage,
) {
  async function findOwnedUpload(input: {
    tenantId: string;
    userId: number;
    uploadSessionId: string;
  }): Promise<{ db: Database; row: UploadRow }> {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT
        upload_session_id,
        tenant_id,
        capture_session_id,
        zone_id,
        task_id,
        created_by_user_id,
        provider_upload_id,
        storage_key,
        content_type,
        declared_size_bytes,
        part_size_bytes,
        total_parts,
        status,
        expires_at,
        updated_at
      FROM smart_capture_upload_sessions
      WHERE tenant_id = ${input.tenantId}
        AND created_by_user_id = ${input.userId}
        AND upload_session_id = ${input.uploadSessionId}::uuid
      LIMIT 1
    `);
    const row = result.rows[0] as UploadRow | undefined;
    if (!row) uploadError("NOT_FOUND", "SMART_CAPTURE_UPLOAD_SESSION_NOT_FOUND");
    return { db, row };
  }

  async function expireRow(db: Database, row: UploadRow): Promise<never> {
    const expired = await db.execute(sql`
      UPDATE smart_capture_upload_sessions
      SET status = 'EXPIRED', updated_at = now()
      WHERE upload_session_id = ${row.upload_session_id}::uuid
        AND status IN ('CREATED', 'UPLOADING', 'ABORTING')
      RETURNING provider_upload_id, storage_key
    `);
    const claimed = expired.rows[0] as
      | { provider_upload_id: string; storage_key: string }
      | undefined;
    if (claimed) {
      await storage
        .abort({
          key: claimed.storage_key,
          providerUploadId: claimed.provider_upload_id,
        })
        .catch(() => undefined);
      await db.execute(sql`
        UPDATE smart_capture_spatial_tasks
        SET status = 'PENDING', storage_key = NULL, content_type = NULL,
            declared_size_bytes = NULL, updated_at = now()
        WHERE tenant_id = ${row.tenant_id}
          AND task_id = ${row.task_id}::uuid
          AND storage_key = ${row.storage_key}
      `);
    }
    uploadError("PRECONDITION_FAILED", "SMART_CAPTURE_UPLOAD_SESSION_EXPIRED");
  }

  async function requireActiveOwnedUpload(input: {
    tenantId: string;
    userId: number;
    uploadSessionId: string;
  }): Promise<{ db: Database; row: UploadRow }> {
    const found = await findOwnedUpload(input);
    const expiresAt = new Date(found.row.expires_at).getTime();
    if (
      expiresAt <= Date.now() &&
      EXPIRABLE_STATUSES.includes(
        found.row.status as (typeof EXPIRABLE_STATUSES)[number],
      )
    ) {
      return expireRow(found.db, found.row);
    }
    if (!ACTIVE_STATUSES.includes(found.row.status as (typeof ACTIVE_STATUSES)[number])) {
      uploadError(
        "PRECONDITION_FAILED",
        `SMART_CAPTURE_UPLOAD_SESSION_${found.row.status}`,
      );
    }
    return found;
  }

  function finalizingRecoveryReady(row: UploadRow): boolean {
    return (
      Date.now() - new Date(row.updated_at).getTime() >=
      SMART_CAPTURE_MULTIPART_FINALIZE_RECOVERY_SECONDS * 1000
    );
  }

  function completedState(row: UploadRow) {
    return {
      uploadSessionId: row.upload_session_id,
      storageKey: row.storage_key,
      contentType: row.content_type,
      declaredSizeBytes: Number(row.declared_size_bytes),
      partSizeBytes: Number(row.part_size_bytes),
      totalParts: Number(row.total_parts),
      uploadedParts: [] as MultipartStoragePart[],
      uploadedBytes: Number(row.declared_size_bytes),
      expiresAt: new Date(row.expires_at).toISOString(),
      storedSizeBytes: Number(row.declared_size_bytes),
      status: "COMPLETED",
    };
  }

  async function finishFinalizing(
    db: Database,
    row: UploadRow,
    knownParts?: MultipartStoragePart[],
  ) {
    let verified: { contentType: string; size: number } | undefined;
    try {
      verified = await storage.verify({
        key: row.storage_key,
        expectedContentType: row.content_type,
        expectedSize: Number(row.declared_size_bytes),
      });
    } catch (verificationError) {
      const parts =
        knownParts ??
        validateCompletedParts(
          row,
          await storage.listParts({
            key: row.storage_key,
            providerUploadId: row.provider_upload_id,
          }),
        );
      try {
        await storage.complete({
          key: row.storage_key,
          providerUploadId: row.provider_upload_id,
          parts: parts.map(part => ({
            partNumber: part.partNumber,
            eTag: part.eTag,
          })),
        });
      } catch (completionError) {
        // Some S3-compatible providers may commit the object and still lose the
        // response. Verify once before preserving FINALIZING for a later retry.
        try {
          verified = await storage.verify({
            key: row.storage_key,
            expectedContentType: row.content_type,
            expectedSize: Number(row.declared_size_bytes),
          });
        } catch {
          throw completionError;
        }
      }
      if (!verified) {
        verified = await storage.verify({
          key: row.storage_key,
          expectedContentType: row.content_type,
          expectedSize: Number(row.declared_size_bytes),
        });
      }
    }
    if (!verified) {
      uploadError("PRECONDITION_FAILED", "SMART_CAPTURE_UPLOAD_OBJECT_NOT_VERIFIED");
    }
    const completed = await db.execute(sql`
      UPDATE smart_capture_upload_sessions
      SET status = 'COMPLETED', completed_at = now(), updated_at = now()
      WHERE upload_session_id = ${row.upload_session_id}::uuid
        AND status = 'FINALIZING'
      RETURNING upload_session_id
    `);
    if (!completed.rows[0]) {
      uploadError("CONFLICT", "SMART_CAPTURE_UPLOAD_FINALIZE_CONFLICT");
    }
    return {
      uploadSessionId: row.upload_session_id,
      storageKey: row.storage_key,
      storedSizeBytes: verified.size,
      status: "COMPLETED",
    };
  }

  async function begin(input: {
    tenantId: string;
    userId: number;
    captureSessionId: string;
    zoneId: string;
    taskId: string;
    contentType: string;
    contentLength: number;
  }) {
    if (!SAFE_IMAGE_TYPES.has(input.contentType)) {
      uploadError("BAD_REQUEST", "SMART_CAPTURE_UNSUPPORTED_IMAGE");
    }
    if (
      !Number.isInteger(input.contentLength) ||
      input.contentLength < 1 ||
      input.contentLength > SMART_CAPTURE_MULTIPART_MAX_BYTES
    ) {
      uploadError("BAD_REQUEST", "SMART_CAPTURE_UPLOAD_SIZE_INVALID");
    }

    const db = await requireDb();
    await cleanupExpired({ tenantId: input.tenantId, limit: 25 });
    const taskResult = await db.execute(sql`
      SELECT t.task_key
      FROM smart_capture_spatial_tasks t
      JOIN smart_capture_sessions s
        ON s.tenant_id = t.tenant_id
       AND s.session_id = t.session_id
      WHERE t.tenant_id = ${input.tenantId}
        AND t.session_id = ${input.captureSessionId}::uuid
        AND t.zone_id = ${input.zoneId}::uuid
        AND t.task_id = ${input.taskId}::uuid
        AND s.status <> 'COMPLETED'
      LIMIT 1
    `);
    const task = taskResult.rows[0] as { task_key: string } | undefined;
    if (!task) uploadError("NOT_FOUND", "SMART_CAPTURE_TASK_NOT_FOUND");

    const existing = await db.execute(sql`
      SELECT
        upload_session_id,
        created_by_user_id,
        content_type,
        declared_size_bytes
      FROM smart_capture_upload_sessions
      WHERE tenant_id = ${input.tenantId}
        AND task_id = ${input.taskId}::uuid
        AND status IN ('CREATED', 'UPLOADING', 'FINALIZING')
        AND (expires_at > now() OR status = 'FINALIZING')
      ORDER BY created_at DESC
      LIMIT 1
    `);
    if (existing.rows[0]) {
      // A begin request carries only mutable file metadata and cannot prove
      // possession of the prior upload session. Silently resuming here can mix
      // already-uploaded parts from one file with a different same-size file.
      // Only the actor-bound resume route with the opaque session id may resume.
      uploadError(
        "CONFLICT",
        "SMART_CAPTURE_UPLOAD_ACTIVE_REQUIRES_CHECKPOINT_RESUME",
      );
    }

    const extension =
      input.contentType === "image/png"
        ? "png"
        : input.contentType === "image/webp"
          ? "webp"
          : "jpg";
    const uploadSessionId = crypto.randomUUID();
    const storageKey = buildSmartCaptureMultipartStorageKey({
      tenantId: input.tenantId,
      captureSessionId: input.captureSessionId,
      zoneId: input.zoneId,
      taskKey: task.task_key,
      uploadSessionId,
      extension,
    });
    const created = await storage.begin({
      key: storageKey,
      contentType: input.contentType,
    });
    const totalParts = Math.ceil(
      input.contentLength / SMART_CAPTURE_MULTIPART_PART_SIZE,
    );

    try {
      await db.transaction(async tx => {
        await tx.execute(sql`
          INSERT INTO smart_capture_upload_sessions (
            upload_session_id,
            tenant_id,
            capture_session_id,
            zone_id,
            task_id,
            created_by_user_id,
            provider_upload_id,
            storage_key,
            content_type,
            declared_size_bytes,
            part_size_bytes,
            total_parts,
            status,
            expires_at
          )
          VALUES (
            ${uploadSessionId}::uuid,
            ${input.tenantId},
            ${input.captureSessionId}::uuid,
            ${input.zoneId}::uuid,
            ${input.taskId}::uuid,
            ${input.userId},
            ${created.providerUploadId},
            ${created.key},
            ${input.contentType},
            ${input.contentLength},
            ${SMART_CAPTURE_MULTIPART_PART_SIZE},
            ${totalParts},
            'CREATED',
            now() + (${SMART_CAPTURE_MULTIPART_TTL_HOURS} * interval '1 hour')
          )
        `);
        await tx.execute(sql`
          UPDATE smart_capture_spatial_tasks
          SET status = 'UPLOAD_PENDING',
              storage_key = ${created.key},
              content_type = ${input.contentType},
              declared_size_bytes = ${input.contentLength},
              updated_at = now()
          WHERE tenant_id = ${input.tenantId}
            AND task_id = ${input.taskId}::uuid
        `);
      });
    } catch (error) {
      await storage
        .abort({
          key: created.key,
          providerUploadId: created.providerUploadId,
        })
        .catch(() => undefined);
      throw error;
    }

    return {
      uploadSessionId,
      storageKey: created.key,
      contentType: input.contentType,
      declaredSizeBytes: input.contentLength,
      partSizeBytes: SMART_CAPTURE_MULTIPART_PART_SIZE,
      totalParts,
      uploadedParts: [] as MultipartStoragePart[],
      uploadedBytes: 0,
      expiresAt: new Date(
        Date.now() + SMART_CAPTURE_MULTIPART_TTL_HOURS * 60 * 60 * 1000,
      ).toISOString(),
      status: "CREATED",
    };
  }

  async function resume(input: {
    tenantId: string;
    userId: number;
    uploadSessionId: string;
  }) {
    const found = await findOwnedUpload(input);
    if (found.row.status === "COMPLETED") {
      return completedState(found.row);
    }
    if (found.row.status === "FINALIZING") {
      if (!finalizingRecoveryReady(found.row)) {
        uploadError("CONFLICT", "SMART_CAPTURE_UPLOAD_FINALIZE_IN_PROGRESS");
      }
      await finishFinalizing(found.db, found.row);
      return completedState(found.row);
    }
    const { db, row } = await requireActiveOwnedUpload(input);
    const parts = validateObservedParts(row, await storage.listParts({
      key: row.storage_key,
      providerUploadId: row.provider_upload_id,
    }));
    const uploadedBytes = parts.reduce((sum, part) => sum + part.size, 0);
    if (parts.length > 0 && row.status === "CREATED") {
      await db.execute(sql`
        UPDATE smart_capture_upload_sessions
        SET status = 'UPLOADING', updated_at = now()
        WHERE upload_session_id = ${row.upload_session_id}::uuid
          AND status = 'CREATED'
      `);
    }
    return {
      uploadSessionId: row.upload_session_id,
      storageKey: row.storage_key,
      contentType: row.content_type,
      declaredSizeBytes: Number(row.declared_size_bytes),
      partSizeBytes: Number(row.part_size_bytes),
      totalParts: Number(row.total_parts),
      uploadedParts: parts,
      uploadedBytes,
      expiresAt: new Date(row.expires_at).toISOString(),
      status: parts.length > 0 ? "UPLOADING" : row.status,
    };
  }

  function validateObservedParts(
    row: UploadRow,
    parts: MultipartStoragePart[],
  ): MultipartStoragePart[] {
    const seen = new Set<number>();
    const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
    for (const part of sorted) {
      if (
        !Number.isInteger(part.partNumber) ||
        part.partNumber < 1 ||
        part.partNumber > row.total_parts ||
        seen.has(part.partNumber) ||
        !part.eTag ||
        part.size < 1 ||
        part.size > expectedPartSize(row, part.partNumber)
      ) {
        uploadError(
          "PRECONDITION_FAILED",
          "SMART_CAPTURE_UPLOAD_PART_MANIFEST_INVALID",
        );
      }
      seen.add(part.partNumber);
    }
    // A short provider part is not considered complete. Returning it would make
    // the browser skip that part forever; omitting it lets the same part number
    // be safely overwritten through a newly presigned URL.
    return sorted.filter(
      part => part.size === expectedPartSize(row, part.partNumber),
    );
  }

  async function presignPart(input: {
    tenantId: string;
    userId: number;
    uploadSessionId: string;
    partNumber: number;
  }) {
    const { row } = await requireActiveOwnedUpload(input);
    if (
      !Number.isInteger(input.partNumber) ||
      input.partNumber < 1 ||
      input.partNumber > row.total_parts
    ) {
      uploadError("BAD_REQUEST", "SMART_CAPTURE_UPLOAD_PART_NUMBER_INVALID");
    }
    // A provider URL is a write capability. Bound it to the server-side upload
    // session so cleanup/expiry cannot leave a longer-lived orphan write URL.
    // Flooring makes the provider URL expire no later than expires_at.
    const expiresInSeconds = smartCaptureMultipartPartUrlTtlSeconds(
      row.expires_at,
    );
    if (expiresInSeconds < 1) {
      uploadError("PRECONDITION_FAILED", "SMART_CAPTURE_UPLOAD_SESSION_EXPIRED");
    }
    const signed = await storage.presignPart({
      key: row.storage_key,
      providerUploadId: row.provider_upload_id,
      partNumber: input.partNumber,
      expiresInSeconds,
    });
    if (
      !Number.isInteger(signed.expiresInSeconds) ||
      signed.expiresInSeconds < 1 ||
      signed.expiresInSeconds > expiresInSeconds
    ) {
      uploadError(
        "PRECONDITION_FAILED",
        "SMART_CAPTURE_UPLOAD_PART_URL_TTL_INVALID",
      );
    }
    return {
      uploadSessionId: row.upload_session_id,
      partNumber: input.partNumber,
      expectedSizeBytes: expectedPartSize(row, input.partNumber),
      uploadUrl: signed.uploadUrl,
      requiredHeaders: {} as Record<string, string>,
      expiresInSeconds: signed.expiresInSeconds,
    };
  }

  async function complete(input: {
    tenantId: string;
    userId: number;
    uploadSessionId: string;
  }) {
    const found = await findOwnedUpload(input);
    if (found.row.status === "COMPLETED") {
      return {
        uploadSessionId: found.row.upload_session_id,
        storageKey: found.row.storage_key,
        storedSizeBytes: Number(found.row.declared_size_bytes),
        status: "COMPLETED",
      };
    }
    if (found.row.status === "FINALIZING") {
      if (!finalizingRecoveryReady(found.row)) {
        uploadError("CONFLICT", "SMART_CAPTURE_UPLOAD_FINALIZE_IN_PROGRESS");
      }
      return finishFinalizing(found.db, found.row);
    }
    const { db, row } = await requireActiveOwnedUpload(input);
    const parts = validateCompletedParts(
      row,
      await storage.listParts({
        key: row.storage_key,
        providerUploadId: row.provider_upload_id,
      }),
    );
    const claimed = await db.execute(sql`
      UPDATE smart_capture_upload_sessions
      SET status = 'FINALIZING', updated_at = now()
      WHERE tenant_id = ${input.tenantId}
        AND created_by_user_id = ${input.userId}
        AND upload_session_id = ${input.uploadSessionId}::uuid
        AND status IN ('CREATED', 'UPLOADING')
        AND expires_at > now()
      RETURNING upload_session_id
    `);
    if (!claimed.rows[0]) {
      uploadError("CONFLICT", "SMART_CAPTURE_UPLOAD_FINALIZE_CONFLICT");
    }

    return finishFinalizing(db, row, parts);
  }

  async function abort(input: {
    tenantId: string;
    userId: number;
    uploadSessionId: string;
  }) {
    const { db, row } = await requireActiveOwnedUpload(input);
    const claimed = await db.execute(sql`
      UPDATE smart_capture_upload_sessions
      SET status = 'ABORTING', updated_at = now()
      WHERE tenant_id = ${input.tenantId}
        AND created_by_user_id = ${input.userId}
        AND upload_session_id = ${input.uploadSessionId}::uuid
        AND status IN ('CREATED', 'UPLOADING')
      RETURNING upload_session_id
    `);
    if (!claimed.rows[0]) {
      uploadError("CONFLICT", "SMART_CAPTURE_UPLOAD_ABORT_CONFLICT");
    }
    try {
      await storage.abort({
        key: row.storage_key,
        providerUploadId: row.provider_upload_id,
      });
      await db.transaction(async tx => {
        await tx.execute(sql`
          UPDATE smart_capture_upload_sessions
          SET status = 'ABORTED', aborted_at = now(), updated_at = now()
          WHERE upload_session_id = ${row.upload_session_id}::uuid
            AND status = 'ABORTING'
        `);
        await tx.execute(sql`
          UPDATE smart_capture_spatial_tasks
          SET status = 'PENDING', storage_key = NULL, content_type = NULL,
              declared_size_bytes = NULL, updated_at = now()
          WHERE tenant_id = ${row.tenant_id}
            AND task_id = ${row.task_id}::uuid
            AND storage_key = ${row.storage_key}
        `);
      });
      return { uploadSessionId: row.upload_session_id, status: "ABORTED" };
    } catch (error) {
      await db.execute(sql`
        UPDATE smart_capture_upload_sessions
        SET status = 'UPLOADING', updated_at = now()
        WHERE upload_session_id = ${row.upload_session_id}::uuid
          AND status = 'ABORTING'
      `);
      throw error;
    }
  }

  async function cleanupExpired(input: {
    tenantId: string;
    limit?: number;
  }): Promise<{ claimed: number; aborted: number }> {
    const db = await requireDb();
    const limit = Math.min(100, Math.max(1, input.limit ?? 25));
    const result = await db.execute(sql`
      WITH stale AS (
        SELECT upload_session_id
        FROM smart_capture_upload_sessions
        WHERE tenant_id = ${input.tenantId}
          AND status IN ('CREATED', 'UPLOADING', 'ABORTING')
          AND expires_at <= now()
        ORDER BY expires_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${limit}
      )
      UPDATE smart_capture_upload_sessions u
      SET status = 'EXPIRED', updated_at = now()
      FROM stale
      WHERE u.upload_session_id = stale.upload_session_id
      RETURNING
        u.upload_session_id,
        u.provider_upload_id,
        u.storage_key,
        u.task_id
    `);
    let aborted = 0;
    for (const value of result.rows as Array<{
      provider_upload_id: string;
      storage_key: string;
      task_id: string;
    }>) {
      try {
        await storage.abort({
          key: value.storage_key,
          providerUploadId: value.provider_upload_id,
        });
        aborted += 1;
      } catch {
        // The database expiry is authoritative. S3 lifecycle remains the final
        // safety net if the provider is unavailable during this cleanup pass.
      }
      await db.execute(sql`
        UPDATE smart_capture_spatial_tasks
        SET status = 'PENDING', storage_key = NULL, content_type = NULL,
            declared_size_bytes = NULL, updated_at = now()
        WHERE tenant_id = ${input.tenantId}
          AND task_id = ${value.task_id}::uuid
          AND storage_key = ${value.storage_key}
      `);
    }
    return { claimed: result.rows.length, aborted };
  }

  return { begin, resume, presignPart, complete, abort, cleanupExpired };
}


