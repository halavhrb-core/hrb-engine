import { z } from "zod";
import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { advisorRef, advisorTypes, maxAdvisorBytes } from "../../shared/advisorMedia";
import { isPlatformSupportIdentity } from "../auth/platformSupport";
import { admittedEnterpriseProcedure, admittedTenantProcedure, router } from "../_core/trpc";
import {
  createPresignedDownload,
  createPresignedUpload,
  deleteStoredObject,
  verifyStoredObject,
} from "../storage";

const SAFE_CONTENT_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
]);

function safeRelativeKey(value: string): string {
  const normalized = value.replace(/^\/+/, "").replace(/\\/g, "/");
  if (!normalized || normalized.includes("..") || normalized.length > 300) {
    throw new Error("INVALID_STORAGE_KEY");
  }
  return normalized;
}

export function requireTenantStorageKey(
  tenantId: string,
  value: string,
): string {
  const key = value.replace(/^\/+/, "").replace(/\\/g, "/");
  const prefix = `tenants/${tenantId}/`;
  // Generic tenant reads/deletes must never grant access to a different
  // member's private advisor objects.
  if (!key.startsWith(prefix) || key.startsWith(prefix + "advisor-media/") ||
      key.includes("..") || key.length > 500) {
    throw new Error("FORBIDDEN_STORAGE_KEY");
  }
  return key;
}

const mediaMeta = z.object({
  contentType: z.enum(advisorTypes),
  contentLength: z.number().int().positive().max(maxAdvisorBytes),
  checksum: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
}).strict();
const mediaRef = z.string().regex(advisorRef);
const privateMedia = admittedEnterpriseProcedure("dashboard", "dashboard").use(({ ctx, next }) => {
  const { user, tenantId } = ctx;
  if (!user || user.status !== "active" || user.tenantId !== tenantId ||
      ctx.enterpriseAccess.tenantId !== tenantId || isPlatformSupportIdentity(user) ||
      !Number.isSafeInteger(user.id) || user.id < 1)
    throw new TRPCError({ code: "FORBIDDEN" });
  if (!process.env.HRB_S3_ENDPOINT?.trim().startsWith("https://") || process.env.HRB_S3_PUBLIC_BASE_URL?.trim())
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PRIVATE_STORAGE_UNAVAILABLE" });
  return next({ ctx: { mediaPrefix: `tenants/${tenantId}/advisor-media/${user.id}/` } });
});

export const storagePresignRouter = router({
  prepareAdvisorMedia: privateMedia.input(mediaMeta).mutation(async ({ ctx, input }) => {
    try {
      const result = await createPresignedUpload({
        key: ctx.mediaPrefix + randomUUID().replaceAll("-", ""),
        contentType: input.contentType,
        contentLength: input.contentLength,
        privateChecksum: input.checksum,
      });
      const ref = result.key.slice(ctx.mediaPrefix.length);
      if (!result.key.startsWith(ctx.mediaPrefix) || !advisorRef.test(ref) ||
          new URL(result.uploadUrl).origin !== new URL(process.env.HRB_S3_ENDPOINT!.trim()).origin)
        throw new Error("INVALID_UPLOAD_TARGET");
      return { uploadUrl: result.uploadUrl, ref };
    } catch {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PRIVATE_STORAGE_UNAVAILABLE" });
    }
  }),
  confirmAdvisorMedia: privateMedia.input(mediaMeta.extend({ ref: mediaRef })).mutation(async ({ ctx, input }) => {
    try {
      const receipt = await verifyStoredObject({
        key: ctx.mediaPrefix + input.ref, expectedContentType: input.contentType,
        expectedSize: input.contentLength, sizeToleranceBytes: 0, expectedChecksum: input.checksum,
      });
      if (receipt.size !== input.contentLength ||
          receipt.contentType?.split(";")[0].trim().toLowerCase() !== input.contentType)
        throw new Error("INVALID_METADATA");
      return { ref: input.ref };
    } catch {
      throw new TRPCError({ code: "BAD_REQUEST", message: "MEDIA_NOT_VERIFIED" });
    }
  }),
  // Only the same signed-in uploader can retrieve a temporary download URL.
  // A chat reference is never itself read permission.
  readAdvisorMedia: privateMedia.input(z.object({ ref: mediaRef }).strict()).mutation(async ({ ctx, input }) => {
    try {
      const key = ctx.mediaPrefix + input.ref;
      const { size, contentType } = await verifyStoredObject({ key });
      if (!size || size > maxAdvisorBytes || !advisorTypes.some(type => type === contentType))
        throw new Error("INVALID_MEDIA");
      const downloadUrl = await createPresignedDownload(key);
      if (new URL(downloadUrl).origin !== new URL(process.env.HRB_S3_ENDPOINT!.trim()).origin)
        throw new Error("INVALID_DOWNLOAD_TARGET");
      return { downloadUrl, size, contentType: contentType! };
    } catch {
      throw new TRPCError({ code: "NOT_FOUND", message: "MEDIA_UNAVAILABLE" });
    }
  }),

  put: admittedTenantProcedure
    .input(
      z.object({
        key: z.string().min(1).max(300),
        contentType: z.string().min(1).max(100),
        contentLength: z
          .number()
          .int()
          .positive()
          .max(16 * 1024 * 1024),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (!SAFE_CONTENT_TYPES.has(input.contentType))
        throw new Error("UNSUPPORTED_CONTENT_TYPE");
      const key = `tenants/${ctx.tenantId}/files/${safeRelativeKey(input.key)}`;
      const result = await createPresignedUpload({
        key,
        contentType: input.contentType,
        contentLength: input.contentLength,
      });
      return {
        uploadUrl: result.uploadUrl,
        storageKey: result.key,
        requiredHeaders: result.requiredHeaders,
        expiresInSeconds: result.expiresInSeconds,
      };
    }),

  get: admittedTenantProcedure
    .input(z.object({ key: z.string().min(1).max(500) }))
    .query(async ({ ctx, input }) => {
      const key = requireTenantStorageKey(ctx.tenantId, input.key);
      return { downloadUrl: await createPresignedDownload(key) };
    }),

  remove: admittedTenantProcedure
    .input(z.object({ key: z.string().min(1).max(500) }))
    .mutation(async ({ ctx, input }) => {
      const key = requireTenantStorageKey(ctx.tenantId, input.key);
      await deleteStoredObject(key);
      return { deleted: true, storageKey: key };
    }),
});
