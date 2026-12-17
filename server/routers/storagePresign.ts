import { z } from "zod";
import { admittedTenantProcedure, router } from "../_core/trpc";
import {
  createPresignedDownload,
  createPresignedUpload,
  deleteStoredObject,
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
  // Access to delivery photos requires a shipment-scoped fleet check and
  // byte verification. Generic file operations must not read or delete them.
  const relative = key.slice(prefix.length).replace(/^\/+/, "");
  if (!key.startsWith(prefix) || relative.startsWith("delivery-proof/") || key.includes("..") || key.length > 500) {
    throw new Error("FORBIDDEN_STORAGE_KEY");
  }
  return key;
}

export const storagePresignRouter = router({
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
