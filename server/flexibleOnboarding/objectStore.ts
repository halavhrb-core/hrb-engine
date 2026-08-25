import { createPresignedUpload } from "../storage";

export type MigrationObjectReference = {
  storageKey: string;
  uploadUrl: string;
  requiredHeaders: Record<string, string>;
  expiresInSeconds: number;
};

/**
 * The migration engine stores object references and manifests, never archive bytes
 * in PostgreSQL. This adapter delegates to HRB's tenant-prefixed storage boundary
 * and therefore fails closed if sovereign object storage is not configured.
 */
export async function issueMigrationObjectUpload(input: {
  tenantId: string;
  manifestId: string;
  chunkOrdinal: number;
  contentType: "text/csv" | "application/json" | "application/zip";
  contentLength: number;
}): Promise<MigrationObjectReference> {
  if (input.contentLength <= 0 || input.contentLength > 10 * 1024 * 1024) throw new Error("MIGRATION_CHUNK_SIZE_INVALID");
  const key = `tenants/${input.tenantId}/migration/${input.manifestId}/chunks/${input.chunkOrdinal}`;
  try {
    const issued = await createPresignedUpload({ key, contentType: input.contentType, contentLength: input.contentLength });
    return { storageKey: issued.key, uploadUrl: issued.uploadUrl, requiredHeaders: issued.requiredHeaders, expiresInSeconds: issued.expiresInSeconds };
  } catch (error) {
    throw new Error(`MIGRATION_OBJECT_STORAGE_NOT_CONFIGURED:${error instanceof Error ? error.message : "unknown"}`);
  }
}
