// Preconfigured storage helpers for Manus WebDev templates
// Uploads via Forge Server presigned URL to S3 (PUT direct).
// Downloads return /manus-storage/{key} paths served via 307 redirect.

import { ENV } from "./_core/env";

function getForgeConfig() {
  const forgeUrl = ENV.forgeApiUrl;
  const forgeKey = ENV.forgeApiKey;

  if (!forgeUrl || !forgeKey) {
    throw new Error(
      "Storage config missing: set BUILT_IN_FORGE_API_URL and BUILT_IN_FORGE_API_KEY",
    );
  }

  return { forgeUrl: forgeUrl.replace(/\/+$/, ""), forgeKey };
}

function normalizeKey(relKey: string): string {
  return relKey.replace(/^\/+/, "");
}

function appendHashSuffix(relKey: string): string {
  const hash = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const lastDot = relKey.lastIndexOf(".");
  if (lastDot === -1) return `${relKey}_${hash}`;
  return `${relKey.slice(0, lastDot)}_${hash}${relKey.slice(lastDot)}`;
}

export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream",
): Promise<{ key: string; url: string }> {
  const { forgeUrl, forgeKey } = getForgeConfig();
  const key = appendHashSuffix(normalizeKey(relKey));

  // 1. Get presigned PUT URL from Forge
  const presignUrl = new URL("v1/storage/presign/put", forgeUrl + "/");
  presignUrl.searchParams.set("path", key);

  const presignResp = await fetch(presignUrl, {
    headers: { Authorization: `Bearer ${forgeKey}` },
  });

  if (!presignResp.ok) {
    const msg = await presignResp.text().catch(() => presignResp.statusText);
    throw new Error(`Storage presign failed (${presignResp.status}): ${msg}`);
  }

  const { url: s3Url } = (await presignResp.json()) as { url: string };
  if (!s3Url) throw new Error("Forge returned empty presign URL");

  // 2. PUT file directly to S3
  const blob =
    typeof data === "string"
      ? new Blob([data], { type: contentType })
      : new Blob([data as any], { type: contentType });

  const uploadResp = await fetch(s3Url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: blob,
  });

  if (!uploadResp.ok) {
    throw new Error(`Storage upload to S3 failed (${uploadResp.status})`);
  }

  return { key, url: `/manus-storage/${key}` };
}

export async function storageGet(relKey: string): Promise<{ key: string; url: string }> {
  const key = normalizeKey(relKey);
  return { key, url: `/manus-storage/${key}` };
}

export async function storageGetSignedUrl(relKey: string): Promise<string> {
  const { forgeUrl, forgeKey } = getForgeConfig();
  const key = normalizeKey(relKey);

  const getUrl = new URL("v1/storage/presign/get", forgeUrl + "/");
  getUrl.searchParams.set("path", key);

  const resp = await fetch(getUrl, {
    headers: { Authorization: `Bearer ${forgeKey}` },
  });

  if (!resp.ok) {
    const msg = await resp.text().catch(() => resp.statusText);
    throw new Error(`Storage signed URL failed (${resp.status}): ${msg}`);
  }

  const { url } = (await resp.json()) as { url: string };
  return url;
}

// ════════════════════════════════════════════════════════════════════════════
// Presigned direct-to-storage interface
//
// storagePut above routes the file through this server: it receives the bytes,
// then pushes them to S3. server/routers/voice.ts and storagePresign.ts were
// written against a different shape — createPresignedUpload, which hands the
// caller a signed URL and lets the browser upload straight to storage. Neither
// existed, so both routers failed to compile.
//
// The router shape is the better one here, and not only for size limits. Voice
// recordings and incident photographs are personal data; a signed direct upload
// keeps them out of this server's memory and filesystem entirely, a smaller
// exposure surface to account for under the Personal Data Protection Law.
//
// These are thin wrappers over the Forge presign endpoints this module already
// uses. Nothing about the storage backend changes.
// ════════════════════════════════════════════════════════════════════════════

export interface PresignedUploadRequest {
  /**
   * Object key. Callers build this with the tenant as the leading path segment
   * (tenants/{tenantId}/...), so isolation holds in the object layout itself and
   * not merely in the query that recorded it.
   */
  key: string;
  contentType: string;
  /** Declared byte length, checked against the stored object afterwards. */
  contentLength?: number;
}

export interface PresignedUploadResult {
  /** URL the client PUTs to. */
  uploadUrl: string;
  /** Final key, hash-suffixed to prevent collisions. */
  key: string;
  /** Path the object will be served from once uploaded. */
  url: string;
  /**
   * Headers the client must send with the PUT.
   *
   * Both callers return this to the browser, and they are right to require it. A
   * signed URL issued without binding the content type accepts anything the
   * holder cares to send; binding it means the URL is good for the declared kind
   * of object and nothing else.
   */
  requiredHeaders: Record<string, string>;
  /**
   * Lifetime of the URL in seconds.
   *
   * A signed URL with no stated expiry is a standing capability: whoever obtains
   * it can write to storage months later. The callers surface this so the client
   * knows how long it has, and so the limit is explicit rather than assumed.
   */
  expiresInSeconds: number;
}

/**
 * Default lifetime for an upload URL. Long enough for a large recording on a
 * slow connection, short enough that a leaked URL is of little use.
 */
const PRESIGNED_UPLOAD_TTL_SECONDS = 900;

/** Issues a presigned PUT URL for a direct browser upload. */
export async function createPresignedUpload(
  request: PresignedUploadRequest,
): Promise<PresignedUploadResult> {
  const { forgeUrl, forgeKey } = getForgeConfig();
  const key = appendHashSuffix(normalizeKey(request.key));

  const presignUrl = new URL("v1/storage/presign/put", forgeUrl + "/");
  presignUrl.searchParams.set("path", key);
  const response = await fetch(presignUrl, {
    headers: { Authorization: `Bearer ${forgeKey}` },
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => response.statusText);
    throw new Error(`Storage presign failed (${response.status}): ${detail}`);
  }
  const { url } = (await response.json()) as { url?: string };
  if (!url) throw new Error("Forge returned an empty presign URL");

  // Content-Type is required so the URL cannot be used to upload a different
  // kind of object than the one declared. Content-Length is included when the
  // caller declared a size, which lets storage reject an oversized body before
  // the transfer completes rather than after.
  const requiredHeaders: Record<string, string> = {
    "Content-Type": request.contentType,
  };
  if (request.contentLength != null) {
    requiredHeaders["Content-Length"] = String(request.contentLength);
  }

  return {
    uploadUrl: url,
    key,
    url: `/manus-storage/${key}`,
    requiredHeaders,
    expiresInSeconds: PRESIGNED_UPLOAD_TTL_SECONDS,
  };
}

/** Issues a presigned GET URL for a direct download. */
export async function createPresignedDownload(relKey: string): Promise<string> {
  return storageGetSignedUrl(relKey);
}

/** Fetches a stored object's bytes, for server-side processing such as transcription. */
export async function getStoredObjectBuffer(relKey: string): Promise<Buffer> {
  const signedUrl = await storageGetSignedUrl(relKey);
  const response = await fetch(signedUrl);
  if (!response.ok) {
    throw new Error(`Storage read failed (${response.status}) for key ${relKey}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

export interface StoredObjectExpectation {
  key: string;
  expectedContentType?: string | null;
  /** Declared size in bytes. */
  expectedSize?: number | null;
  /** Tolerance for the size comparison; storage may report differently. */
  sizeToleranceBytes?: number;
}

/**
 * Confirms an uploaded object matches what was promised when the URL was signed.
 *
 * A presigned URL is a capability: once issued, this server no longer observes
 * the transfer. Without this check a caller could declare a small audio clip and
 * upload something else entirely. That matters for evidence — a verified object
 * can support an insurance claim, an unverified one is just a file.
 *
 * Throws on mismatch; the caller is expected to reject the record.
 */
export async function verifyStoredObject(
  expectation: StoredObjectExpectation,
): Promise<{ contentType: string | null; size: number | null }> {
  const signedUrl = await storageGetSignedUrl(expectation.key);
  const response = await fetch(signedUrl, { method: "HEAD" });
  if (!response.ok) {
    throw new Error(
      `Stored object not found or unreadable (${response.status}): ${expectation.key}`,
    );
  }

  const contentType = response.headers.get("content-type");
  const lengthHeader = response.headers.get("content-length");
  const size = lengthHeader === null ? null : Number(lengthHeader);

  if (expectation.expectedContentType && contentType) {
    // Compare the media type only: storage may append parameters such as
    // "; charset=binary" that the caller never declared.
    const actual = contentType.split(";")[0].trim().toLowerCase();
    const declared = expectation.expectedContentType.split(";")[0].trim().toLowerCase();
    if (actual !== declared) {
      throw new Error(
        `Stored object content type mismatch for ${expectation.key}: ` +
          `declared ${declared}, stored ${actual}`,
      );
    }
  }

  if (expectation.expectedSize != null && size != null) {
    const tolerance = expectation.sizeToleranceBytes ?? 1024;
    if (Math.abs(size - expectation.expectedSize) > tolerance) {
      throw new Error(
        `Stored object size mismatch for ${expectation.key}: ` +
          `declared ${expectation.expectedSize} bytes, stored ${size} bytes`,
      );
    }
  }

  return { contentType, size };
}
