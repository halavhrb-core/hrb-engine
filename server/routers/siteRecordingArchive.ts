import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import {
  createPresignedDownload,
  createPresignedUpload,
  deleteStoredObject,
  verifyStoredObject,
} from "../storage";
import { requireDb } from "./_helpers";
import { siteRecordingDeleteLeaseCutoff } from "../siteRecordingDeletionLease";
import { siteRecordingPlaybackTtlSeconds } from "../siteRecordingPlaybackLease";
import { isTenantAdminRole } from "../auth/tenantAdminRole";
import { siteRecordingUploadTtlSeconds } from "../siteRecordingUploadLease";

const access = admittedEnterpriseProcedure("monitoring", "monitoring");
const VIDEO_CONTENT_TYPE =
  /^video\/(webm|mp4)(;codecs=[a-z0-9._,-]+)?$/i;
const MAX_RECORDING_BYTES = 512 * 1024 * 1024;
const MAX_RECORDING_SECONDS = 15 * 60;
const MAX_RETENTION_DAYS = 30;

const recordingId = z.string().uuid();
const linkId = z.string().uuid();

function requireAdmin(user: { role: string; tenantRole?: string | null }) {
  if (user.role !== "admin" || !isTenantAdminRole(user.tenantRole)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "إدارة أرشيف التسجيلات لمدير المؤسسة",
    });
  }
}

type ArchiveDb = Awaited<ReturnType<typeof requireDb>>;
type ArchiveTx = Parameters<Parameters<ArchiveDb["transaction"]>[0]>[0];

async function assertCurrentTenantAdmin(
  tx: ArchiveTx,
  tenantId: string,
  actorId: number,
) {
  const authority = await tx.execute(sql`
    SELECT 1
    FROM users AS actor
    JOIN tenant_memberships AS membership
      ON membership.user_open_id=actor.openid
     AND membership.tenant_id=${tenantId}
     AND membership.status='active'
     AND lower(btrim(membership.tenant_role)) IN (
       'admin','tenant_admin','owner','business_owner'
     )
    WHERE actor.id=${actorId}
      AND actor.role='admin'
      AND actor.status='active'
    FOR SHARE OF actor, membership
  `);
  if (!authority.rows[0]) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "إدارة أرشيف التسجيلات لمدير المؤسسة",
    });
  }
}

function notFound(): never {
  throw new TRPCError({
    code: "NOT_FOUND",
    message: "التسجيل غير متاح لهذا الحساب أو انتهت مدة الاحتفاظ",
  });
}

type RecordingRow = {
  id: string;
  link_id: string;
  branch_id: number;
  storage_key: string;
  content_type: string;
  declared_size_bytes: string | number;
  duration_seconds: number;
  retention_days: number;
  status: string;
  created_at: Date | string;
  retention_expires_at: Date | string;
};

export const siteRecordingArchiveRouter = router({
  capabilities: access.query(() => ({
    mode: "SERVER_ARCHIVE" as const,
    maxDurationSeconds: MAX_RECORDING_SECONDS,
    maxBytes: MAX_RECORDING_BYTES,
    maxRetentionDays: MAX_RETENTION_DAYS,
    uploadVerificationRequired: true,
    playbackRequiresUnexpiredTenantRow: true,
    physicalCameraVerified: false,
  })),

  prepare: access
    .input(
      z
        .object({
          linkId,
          contentType: z.string().min(1).max(100).regex(VIDEO_CONTENT_TYPE),
          contentLength: z
            .number()
            .int()
            .positive()
            .max(MAX_RECORDING_BYTES),
          durationSeconds: z
            .number()
            .int()
            .positive()
            .max(MAX_RECORDING_SECONDS),
          retentionDays: z.number().int().min(1).max(MAX_RETENTION_DAYS),
        })
        .strict(),
    )
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx.user);
      const db = await requireDb();
      return db.transaction(async tx => {
        await assertCurrentTenantAdmin(tx, ctx.tenantId, ctx.user.id);
        const link = await tx.execute(sql`
          SELECT
            id,
            branch_id,
            session_expires_at AS "sessionExpiresAt"
          FROM site_live_links
          WHERE tenant_id=${ctx.tenantId}
            AND id=${input.linkId}::uuid
            AND created_by=${ctx.user.id}
            AND status='ACTIVE'
            AND allow_recording=true
            AND session_expires_at>now()
          FOR SHARE
        `);
        if (!link.rows[0]) notFound();
        const expiresInSeconds = siteRecordingUploadTtlSeconds(
          link.rows[0].sessionExpiresAt as Date | string | null | undefined,
          new Date(),
        );
        if (expiresInSeconds < 1) notFound();

        const id = randomUUID();
        const extension = input.contentType.toLowerCase().includes("mp4")
          ? "mp4"
          : "webm";
        const upload = await createPresignedUpload({
          key:
            `tenants/${ctx.tenantId}/site-recordings/${input.linkId}/` +
            `${id}.${extension}`,
          contentType: input.contentType,
          contentLength: input.contentLength,
          expiresInSeconds,
        });

        try {
          await tx.execute(sql`
            INSERT INTO site_live_recordings(
              id,tenant_id,link_id,branch_id,recorded_by,storage_key,
              content_type,declared_size_bytes,duration_seconds,retention_days,
              retention_expires_at
            ) VALUES(
              ${id}::uuid,${ctx.tenantId},${input.linkId}::uuid,
              ${Number(link.rows[0].branch_id)},${ctx.user.id},${upload.key},
              ${input.contentType},${input.contentLength},
              ${input.durationSeconds},${input.retentionDays},
              now()+make_interval(days=>${input.retentionDays})
            )
          `);
        } catch {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "تعذر تسجيل طلب الأرشفة؛ لم يُعتمد أي ملف",
          });
        }

        return {
          recordingId: id,
          uploadUrl: upload.uploadUrl,
          requiredHeaders: upload.requiredHeaders,
          expiresInSeconds: upload.expiresInSeconds,
        };
      });
    }),

  finalize: access
    .input(z.object({ recordingId }).strict())
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx.user);
      const db = await requireDb();
      return db.transaction(async tx => {
        await assertCurrentTenantAdmin(tx, ctx.tenantId, ctx.user.id);
        const result = await tx.execute(sql`
          SELECT *
          FROM site_live_recordings
          WHERE tenant_id=${ctx.tenantId}
            AND id=${input.recordingId}::uuid
            AND recorded_by=${ctx.user.id}
            AND status='UPLOADING'
          FOR UPDATE
        `);
        const row = result.rows[0] as unknown as RecordingRow | undefined;
        if (!row) notFound();

        await verifyStoredObject({
          key: row.storage_key,
          expectedContentType: row.content_type,
          expectedSize: Number(row.declared_size_bytes),
          sizeToleranceBytes: 0,
        });

        const updated = await tx.execute(sql`
          UPDATE site_live_recordings
          SET status='AVAILABLE',verified_at=now()
          WHERE tenant_id=${ctx.tenantId}
            AND id=${input.recordingId}::uuid
            AND recorded_by=${ctx.user.id}
            AND status='UPLOADING'
          RETURNING id,retention_expires_at
        `);
        if (!updated.rows[0]) notFound();
        return {
          available: true,
          recordingId: input.recordingId,
          retentionExpiresAt: updated.rows[0].retention_expires_at,
        };
      });
    }),

  list: access
    .input(z.object({ linkId: linkId.optional() }).default({}))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const result = await db.execute(sql`
        SELECT
          r.id,
          r.link_id AS "linkId",
          r.branch_id AS "siteId",
          r.content_type AS "contentType",
          r.declared_size_bytes AS "sizeBytes",
          r.duration_seconds AS "durationSeconds",
          r.retention_days AS "retentionDays",
          r.created_at AS "createdAt",
          r.retention_expires_at AS "retentionExpiresAt"
        FROM site_live_recordings r
        JOIN site_live_links l
          ON l.tenant_id=r.tenant_id AND l.id=r.link_id
        WHERE r.tenant_id=${ctx.tenantId}
          AND r.recorded_by=${ctx.user.id}
          AND l.created_by=${ctx.user.id}
          AND r.status='AVAILABLE'
          AND r.retention_expires_at>now()
          ${input.linkId ? sql`AND r.link_id=${input.linkId}::uuid` : sql``}
        ORDER BY r.created_at DESC
        LIMIT 100
      `);
      return result.rows;
    }),

  playback: access
    .input(z.object({ recordingId }).strict())
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const result = await db.execute(sql`
        SELECT r.storage_key,r.retention_expires_at
        FROM site_live_recordings r
        JOIN site_live_links l
          ON l.tenant_id=r.tenant_id AND l.id=r.link_id
        WHERE r.tenant_id=${ctx.tenantId}
          AND r.id=${input.recordingId}::uuid
          AND r.recorded_by=${ctx.user.id}
          AND l.created_by=${ctx.user.id}
          AND r.status='AVAILABLE'
          AND r.retention_expires_at>now()
      `);
      const row = result.rows[0];
      const key = String(row?.storage_key ?? "");
      const expiresInSeconds = siteRecordingPlaybackTtlSeconds(
        row?.retention_expires_at as Date | string | null | undefined,
        new Date(),
      );
      if (!key || expiresInSeconds < 1) notFound();
      return {
        playbackUrl: await createPresignedDownload(key, expiresInSeconds),
        expiresInSeconds,
      };
    }),

  remove: access
    .input(z.object({ recordingId }).strict())
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx.user);
      const db = await requireDb();
      const staleDeleteClaim = siteRecordingDeleteLeaseCutoff(new Date());
      const selected = await db.transaction(async tx => {
        await assertCurrentTenantAdmin(tx, ctx.tenantId, ctx.user.id);
        return tx.execute(sql`
          UPDATE site_live_recordings
          SET status='DELETING',delete_claimed_at=now()
          WHERE tenant_id=${ctx.tenantId}
            AND id=${input.recordingId}::uuid
            AND recorded_by=${ctx.user.id}
            AND (
              status IN ('AVAILABLE','DELETE_FAILED')
              OR (status='DELETING' AND delete_claimed_at<=${staleDeleteClaim})
            )
          RETURNING storage_key,delete_claimed_at
        `);
      });
      const key = String(selected.rows[0]?.storage_key ?? "");
      const claimToken = selected.rows[0]?.delete_claimed_at;
      if (!key || !claimToken) notFound();
      try {
        await deleteStoredObject(key);
        await db.execute(sql`
          UPDATE site_live_recordings
          SET status='DELETED',deleted_at=now(),delete_claimed_at=NULL
          WHERE tenant_id=${ctx.tenantId}
            AND id=${input.recordingId}::uuid
            AND status='DELETING'
            AND delete_claimed_at=${claimToken}
        `);
      } catch {
        await db.execute(sql`
          UPDATE site_live_recordings
          SET status='DELETE_FAILED',delete_claimed_at=NULL
          WHERE tenant_id=${ctx.tenantId}
            AND id=${input.recordingId}::uuid
            AND status='DELETING'
            AND delete_claimed_at=${claimToken}
        `);
        throw new TRPCError({
          code: "SERVICE_UNAVAILABLE",
          message: "تعذر حذف الكائن؛ حُجب التشغيل وستعاد محاولة الحذف",
        });
      }
      return { deleted: true };
    }),

  purgeExpired: access
    .input(z.object({ limit: z.number().int().min(1).max(50).default(25) }))
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx.user);
      const db = await requireDb();
      const staleDeleteClaim = siteRecordingDeleteLeaseCutoff(new Date());
      const claimed = await db.transaction(async tx => {
        await assertCurrentTenantAdmin(tx, ctx.tenantId, ctx.user.id);
        const rows = await tx.execute(sql`
          WITH picked AS (
            SELECT id
            FROM site_live_recordings
            WHERE tenant_id=${ctx.tenantId}
              AND retention_expires_at<=now()
              AND (
                status IN ('AVAILABLE','DELETE_FAILED')
                OR (status='DELETING' AND delete_claimed_at<=${staleDeleteClaim})
              )
            ORDER BY retention_expires_at
            LIMIT ${input.limit}
            FOR UPDATE SKIP LOCKED
          )
          UPDATE site_live_recordings AS recording
          SET status='DELETING',delete_claimed_at=now()
          FROM picked
          WHERE recording.tenant_id=${ctx.tenantId}
            AND recording.id=picked.id
          RETURNING
            recording.id,
            recording.storage_key,
            recording.delete_claimed_at
        `);
        return rows.rows as Array<{
          id: string;
          storage_key: string;
          delete_claimed_at: Date | string;
        }>;
      });

      let deleted = 0;
      let failed = 0;
      for (const row of claimed) {
        try {
          await deleteStoredObject(row.storage_key);
          await db.execute(sql`
            UPDATE site_live_recordings
            SET status='DELETED',deleted_at=now(),delete_claimed_at=NULL
            WHERE tenant_id=${ctx.tenantId}
              AND id=${row.id}::uuid
              AND status='DELETING'
              AND delete_claimed_at=${row.delete_claimed_at}
          `);
          deleted += 1;
        } catch {
          await db.execute(sql`
            UPDATE site_live_recordings
            SET status='DELETE_FAILED',delete_claimed_at=NULL
            WHERE tenant_id=${ctx.tenantId}
              AND id=${row.id}::uuid
              AND status='DELETING'
              AND delete_claimed_at=${row.delete_claimed_at}
          `);
          failed += 1;
        }
      }
      return { claimed: claimed.length, deleted, failed };
    }),
});



