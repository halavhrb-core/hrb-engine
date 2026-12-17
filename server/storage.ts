/**
 * HRB object storage — Saudi-hosted, S3-compatible, under HRB's own credentials.
 *
 * WHAT THIS FILE USED TO DO
 *
 * Every upload was signed with the development platform's API key against that
 * platform's presign endpoint, and every download was served from a
 * platform-owned path. Bills of lading, insurance claims, driver ID images and
 * audit documents were therefore held on infrastructure HRB does not control,
 * reachable only through a credential HRB does not hold.
 *
 * WHY THAT IS WORSE THAN THE EQUIVALENT MAPS DEFECT
 *
 * A map query is a coordinate in transit for the length of one request. A stored
 * object is the document itself, and it stays. Four consequences:
 *
 *  - PDPL: a driver's national ID scan is personal data of the most sensitive
 *    kind. Custody, not merely transport, has to be accounted for.
 *  - SDAIA supervision: the processing record must name every processor and every
 *    storage location. An undocumented third-party bucket cannot be named.
 *  - Insurance evidence: `verifyStoredObject` below proves an object matches what
 *    was declared, and migration 0020 requires a SHA-256 for every document row.
 *    Both establish INTEGRITY. Neither establishes CUSTODY, and an adjuster may
 *    reasonably ask who held the file.
 *  - Continuity: the archive depended on a key HRB could not renew or revoke. Had
 *    that key lapsed the documents would not have vanished — they would have
 *    become unreachable, which for an audit is the same thing.
 *
 * `server/privacy-gates.test.ts` asserts this module carries no reference to the
 * built-in platform credentials. The gate was written on purpose; the code had
 * drifted from it, and the drift came from the development environment rather
 * than from any requirement of the business.
 *
 * WHAT CHANGED AND WHAT DID NOT
 *
 * Only the backend changed. Presigning is now performed locally with the AWS SDK
 * — already a dependency of this project: @aws-sdk/client-s3 and
 * s3-request-presigner were installed but unused, so the intent to own this layer
 * predates me and was simply never finished. Every guarantee already present in
 * this file is preserved, because each was a deliberate decision:
 *
 *   - Object keys are laid out `tenants/{tenantId}/...` by callers, so isolation
 *     holds in the storage layout itself and not only in the row that recorded
 *     the upload. A leaked key from one tenant does not name another's objects.
 *   - Presigned uploads bind Content-Type, so a URL issued for an audio clip
 *     cannot be reused to store something else.
 *   - The upload URL lifetime is 900 seconds and stated explicitly. A signed URL
 *     with no declared expiry is a standing write capability.
 *   - Uploads go browser-to-storage directly, so voice recordings and incident
 *     photographs never enter this server's memory or filesystem — a smaller
 *     exposure surface to account for under PDPL.
 *   - `verifyStoredObject` re-checks the object afterwards, because a presigned
 *     URL is a capability this server stops observing once issued.
 *
 * OPERATIONAL LIMIT, STATED PLAINLY
 *
 * Uploads will NOT work until Saudi-hosted storage is configured. This module
 * fails loudly with the missing variables named; it does not fall back to a proxy
 * and does not silently accept files it cannot store. An unavailable feature that
 * says so is honest. A feature that appears to work while placing documents
 * outside the Kingdom is not.
 *
 * Required environment (all mandatory):
 *   HRB_S3_ENDPOINT           https endpoint of the Saudi-region S3 service
 *   HRB_S3_BUCKET             bucket name
 *   HRB_S3_REGION             region identifier
 *   HRB_S3_ACCESS_KEY_ID      access key
 *   HRB_S3_SECRET_ACCESS_KEY  secret key
 * Optional:
 *   HRB_S3_PUBLIC_BASE_URL    CDN/base URL for serving objects; defaults to the
 *                             internal `/hrb-storage/{key}` route
 */
import crypto from "node:crypto";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

type StorageConfig = {
  client: S3Client;
  bucket: string;
  publicBaseUrl: string | null;
};

let cached: StorageConfig | null = null;

/**
 * Builds the storage client, or refuses with every missing variable named.
 *
 * Listing all of them in one message matters more than it appears: an operator
 * told only about the first configures it, redeploys, and discovers the second.
 * Five sequential deployments to learn five variables is how a configuration
 * step becomes an outage.
 */
function getStorageConfig(): StorageConfig {
  if (cached) return cached;

  const endpoint = (process.env.HRB_S3_ENDPOINT ?? "").trim();
  const bucket = (process.env.HRB_S3_BUCKET ?? "").trim();
  const region = (process.env.HRB_S3_REGION ?? "").trim();
  const accessKeyId = (process.env.HRB_S3_ACCESS_KEY_ID ?? "").trim();
  const secretAccessKey = (process.env.HRB_S3_SECRET_ACCESS_KEY ?? "").trim();

  const missing = (
    [
      ["HRB_S3_ENDPOINT", endpoint],
      ["HRB_S3_BUCKET", bucket],
      ["HRB_S3_REGION", region],
      ["HRB_S3_ACCESS_KEY_ID", accessKeyId],
      ["HRB_S3_SECRET_ACCESS_KEY", secretAccessKey],
    ] as const
  )
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(
      `HRB object storage is not configured: ${missing.join(", ")} not set. ` +
        "HRB stores documents in Saudi-hosted, S3-compatible storage under its " +
        "own credentials; uploads are never routed through a third-party proxy.",
    );
  }

  cached = {
    client: new S3Client({
      region,
      endpoint,
      // Required by most non-AWS S3-compatible services and harmless on AWS:
      // without it the SDK builds virtual-host style URLs such endpoints do not
      // resolve.
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    }),
    bucket,
    publicBaseUrl:
      (process.env.HRB_S3_PUBLIC_BASE_URL ?? "").trim().replace(/\/+$/, "") ||
      null,
  };
  return cached;
}

/**
 * Strips leading slashes and refuses traversal.
 *
 * Callers prefix keys with `tenants/{tenantId}/`. A key containing `..` could
 * climb out of that prefix and address another tenant's objects, defeating the
 * isolation the layout exists to provide — so it is refused rather than
 * sanitised. Silently rewriting a hostile key hides the attempt.
 */
function normalizeKey(relKey: string): string {
  const key = relKey.replace(/^\/+/, "");
  if (!key) throw new Error("Storage key must not be empty");
  if (key.includes("..")) {
    throw new Error(`Storage key must not contain path traversal: ${relKey}`);
  }
  return key;
}

function appendHashSuffix(relKey: string): string {
  const hash = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const lastDot = relKey.lastIndexOf(".");
  if (lastDot === -1) return `${relKey}_${hash}`;
  return `${relKey.slice(0, lastDot)}_${hash}${relKey.slice(lastDot)}`;
}

/** Public path for a stored object. */
function publicUrlFor(key: string): string {
  const { publicBaseUrl } = getStorageConfig();
  return publicBaseUrl ? `${publicBaseUrl}/${key}` : `/hrb-storage/${key}`;
}

/**
 * Signed URL lifetimes. Long enough for a large recording on a slow connection,
 * short enough that a leaked URL is of little use.
 */
const PRESIGNED_UPLOAD_TTL_SECONDS = 900;
const PRESIGNED_DOWNLOAD_TTL_SECONDS = 300;
const SMART_CAPTURE_MULTIPART_SESSION_TTL_SECONDS = 24 * 60 * 60;

/** Server-side upload, for bytes this server already holds. */
export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream",
): Promise<{ key: string; url: string }> {
  const { client, bucket } = getStorageConfig();
  const key = appendHashSuffix(normalizeKey(relKey));

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: typeof data === "string" ? Buffer.from(data, "utf8") : data,
      ContentType: contentType,
    }),
  );

  return { key, url: publicUrlFor(key) };
}

export async function storageGet(
  relKey: string,
): Promise<{ key: string; url: string }> {
  const key = normalizeKey(relKey);
  return { key, url: publicUrlFor(key) };
}

/** Time-limited read URL for an object. */
export async function storageGetSignedUrl(
  relKey: string,
  expiresInSeconds = PRESIGNED_DOWNLOAD_TTL_SECONDS,
): Promise<string> {
  const { client, bucket } = getStorageConfig();
  const key = normalizeKey(relKey);
  if (
    !Number.isInteger(expiresInSeconds) ||
    expiresInSeconds < 1 ||
    expiresInSeconds > PRESIGNED_DOWNLOAD_TTL_SECONDS
  ) {
    throw new Error("STORAGE_PRESIGNED_DOWNLOAD_TTL_INVALID");
  }
  return getSignedUrl(
    client,
    new GetObjectCommand({ Bucket: bucket, Key: key }),
    { expiresIn: expiresInSeconds },
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Presigned direct-to-storage interface
//
// `storagePut` routes bytes through this server. `server/routers/voice.ts` and
// `storagePresign.ts` were written against this second shape instead, which hands
// the caller a signed URL and lets the browser upload straight to storage.
//
// That shape is the better one, and not only for request size limits. Voice
// recordings and incident photographs are personal data; a direct upload keeps
// them out of this server's memory and filesystem entirely, a smaller exposure
// surface to account for under the Personal Data Protection Law.
// ════════════════════════════════════════════════════════════════════════════

export interface PresignedUploadRequest {
  /**
   * Object key. Callers build this with the tenant as the leading path segment
   * (`tenants/{tenantId}/...`), so isolation holds in the object layout itself
   * and not merely in the row that recorded the upload.
   */
  key: string;
  contentType: string;
  /** Declared byte length, checked against the stored object afterwards. */
  contentLength?: number;
  /** Optional caller-requested lifetime, never allowed above the storage cap. */
  expiresInSeconds?: number;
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
   * A signed URL issued without binding the content type accepts anything the
   * holder cares to send; binding it means the URL is good for the declared kind
   * of object and nothing else.
   */
  requiredHeaders: Record<string, string>;
  /**
   * Lifetime of the URL in seconds.
   *
   * A signed URL with no stated expiry is a standing capability: whoever obtains
   * it can write to storage months later. Surfacing the limit makes it explicit
   * rather than assumed.
   */
  expiresInSeconds: number;
}

/** Issues a presigned PUT URL for a direct browser upload. */
export async function createPresignedUpload(
  request: PresignedUploadRequest,
): Promise<PresignedUploadResult> {
  const { client, bucket } = getStorageConfig();
  const key = appendHashSuffix(normalizeKey(request.key));
  const expiresInSeconds =
    request.expiresInSeconds ?? PRESIGNED_UPLOAD_TTL_SECONDS;
  if (
    !Number.isInteger(expiresInSeconds) ||
    expiresInSeconds < 1 ||
    expiresInSeconds > PRESIGNED_UPLOAD_TTL_SECONDS
  ) {
    throw new Error("STORAGE_PRESIGNED_UPLOAD_TTL_INVALID");
  }

  // ContentType is part of the signature, so the URL cannot be used to store a
  // different kind of object than the one declared. ContentLength is included
  // when the caller declared a size, letting storage reject an oversized body
  // during the transfer rather than after it completes.
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    ContentType: request.contentType,
    ...(request.contentLength != null
      ? { ContentLength: request.contentLength }
      : {}),
  });

  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: expiresInSeconds,
  });

  const requiredHeaders: Record<string, string> = {
    "Content-Type": request.contentType,
  };
  if (request.contentLength != null) {
    requiredHeaders["Content-Length"] = String(request.contentLength);
  }

  return {
    uploadUrl,
    key,
    url: publicUrlFor(key),
    requiredHeaders,
    expiresInSeconds,
  };
}

export interface MultipartUploadRequest {
  key: string;
  contentType: string;
}

export interface MultipartUploadResult {
  key: string;
  providerUploadId: string;
  expiresInSeconds: number;
}

export interface MultipartUploadedPart {
  partNumber: number;
  eTag: string;
  size: number;
}

// Starts a native S3-compatible multipart upload. The provider upload ID stays
// server-side; clients receive only a short-lived URL for one bounded part.
export async function createMultipartUpload(
  request: MultipartUploadRequest,
): Promise<MultipartUploadResult> {
  const { client, bucket } = getStorageConfig();
  const key = appendHashSuffix(normalizeKey(request.key));
  const created = await client.send(
    new CreateMultipartUploadCommand({
      Bucket: bucket,
      Key: key,
      ContentType: request.contentType,
    }),
  );
  if (!created.UploadId) {
    throw new Error("STORAGE_MULTIPART_UPLOAD_ID_MISSING");
  }
  return {
    key,
    providerUploadId: created.UploadId,
    expiresInSeconds: SMART_CAPTURE_MULTIPART_SESSION_TTL_SECONDS,
  };
}

export async function createPresignedMultipartPart(input: {
  key: string;
  providerUploadId: string;
  partNumber: number;
  expiresInSeconds?: number;
}): Promise<{ uploadUrl: string; expiresInSeconds: number }> {
  const { client, bucket } = getStorageConfig();
  const key = normalizeKey(input.key);
  const expiresInSeconds =
    input.expiresInSeconds ?? PRESIGNED_UPLOAD_TTL_SECONDS;
  if (
    !input.providerUploadId ||
    !Number.isInteger(input.partNumber) ||
    input.partNumber < 1 ||
    input.partNumber > 10000 ||
    !Number.isInteger(expiresInSeconds) ||
    expiresInSeconds < 1 ||
    expiresInSeconds > PRESIGNED_UPLOAD_TTL_SECONDS
  ) {
    throw new Error("STORAGE_MULTIPART_PART_INVALID");
  }
  const uploadUrl = await getSignedUrl(
    client,
    new UploadPartCommand({
      Bucket: bucket,
      Key: key,
      UploadId: input.providerUploadId,
      PartNumber: input.partNumber,
    }),
    { expiresIn: expiresInSeconds },
  );
  return {
    uploadUrl,
    expiresInSeconds,
  };
}

export async function listMultipartUploadParts(input: {
  key: string;
  providerUploadId: string;
}): Promise<MultipartUploadedPart[]> {
  const { client, bucket } = getStorageConfig();
  const key = normalizeKey(input.key);
  const parts: MultipartUploadedPart[] = [];
  let marker: string | undefined;
  do {
    const page = await client.send(
      new ListPartsCommand({
        Bucket: bucket,
        Key: key,
        UploadId: input.providerUploadId,
        ...(marker ? { PartNumberMarker: marker } : {}),
      }),
    );
    for (const part of page.Parts ?? []) {
      if (
        part.PartNumber == null ||
        !part.ETag ||
        part.Size == null
      ) {
        throw new Error("STORAGE_MULTIPART_PART_METADATA_INCOMPLETE");
      }
      parts.push({
        partNumber: part.PartNumber,
        eTag: part.ETag,
        size: part.Size,
      });
    }
    marker = page.IsTruncated
      ? String(page.NextPartNumberMarker ?? "")
      : undefined;
    if (page.IsTruncated && !marker) {
      throw new Error("STORAGE_MULTIPART_PAGINATION_INVALID");
    }
  } while (marker);
  return parts;
}

export async function completeMultipartUpload(input: {
  key: string;
  providerUploadId: string;
  parts: Array<{ partNumber: number; eTag: string }>;
}): Promise<void> {
  const { client, bucket } = getStorageConfig();
  const key = normalizeKey(input.key);
  if (input.parts.length < 1 || input.parts.length > 10000) {
    throw new Error("STORAGE_MULTIPART_PARTS_REQUIRED");
  }
  await client.send(
    new CompleteMultipartUploadCommand({
      Bucket: bucket,
      Key: key,
      UploadId: input.providerUploadId,
      MultipartUpload: {
        Parts: input.parts.map(part => ({
          PartNumber: part.partNumber,
          ETag: part.eTag,
        })),
      },
    }),
  );
}

export async function abortMultipartUpload(input: {
  key: string;
  providerUploadId: string;
}): Promise<void> {
  const { client, bucket } = getStorageConfig();
  await client.send(
    new AbortMultipartUploadCommand({
      Bucket: bucket,
      Key: normalizeKey(input.key),
      UploadId: input.providerUploadId,
    }),
  );
}


/** Issues a presigned GET URL for a direct download. */
export async function createPresignedDownload(
  relKey: string,
  expiresInSeconds = PRESIGNED_DOWNLOAD_TTL_SECONDS,
): Promise<string> {
  return storageGetSignedUrl(relKey, expiresInSeconds);
}

/** Deletes one tenant-scoped object selected by an already-authorized caller. */
export async function deleteStoredObject(relKey: string): Promise<void> {
  const { client, bucket } = getStorageConfig();
  const key = normalizeKey(relKey);
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

/** Fetches a stored object's bytes, for server-side processing such as transcription. */
export async function getStoredObjectBuffer(relKey: string): Promise<Buffer> {
  const { client, bucket } = getStorageConfig();
  const key = normalizeKey(relKey);
  const response = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );
  if (!response.Body) {
    throw new Error(`Storage read returned no body for key ${key}`);
  }
  const chunks: Buffer[] = [];
  for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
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
  const { client, bucket } = getStorageConfig();
  const key = normalizeKey(expectation.key);

  let head;
  try {
    head = await client.send(
      new HeadObjectCommand({ Bucket: bucket, Key: key }),
    );
  } catch (error) {
    throw new Error(
      `Stored object not found or unreadable: ${key} (${
        error instanceof Error ? error.message : String(error)
      })`,
    );
  }

  const contentType = head.ContentType ?? null;
  const size = head.ContentLength ?? null;

  if (expectation.expectedContentType && contentType) {
    // Compare the media type only: storage may append parameters such as
    // "; charset=binary" that the caller never declared.
    const actual = contentType.split(";")[0].trim().toLowerCase();
    const declared = expectation.expectedContentType
      .split(";")[0]
      .trim()
      .toLowerCase();
    if (actual !== declared) {
      throw new Error(
        `Stored object content type mismatch for ${key}: ` +
          `declared ${declared}, stored ${actual}`,
      );
    }
  }

  if (expectation.expectedSize != null && size != null) {
    const tolerance = expectation.sizeToleranceBytes ?? 1024;
    if (Math.abs(size - expectation.expectedSize) > tolerance) {
      throw new Error(
        `Stored object size mismatch for ${key}: ` +
          `declared ${expectation.expectedSize} bytes, stored ${size} bytes`,
      );
    }
  }

  return { contentType, size };
}



