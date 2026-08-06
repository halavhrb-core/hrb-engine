import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { assertHrbOwnedStorageConfigured } from "./_core/privacyGate";

const MAX_OBJECT_BYTES = 16 * 1024 * 1024;
let cachedClient: S3Client | null = null;

function storageConfig() {
  assertHrbOwnedStorageConfigured();
  return {
    bucket: process.env.HRB_S3_BUCKET!.trim(),
    region: process.env.HRB_S3_REGION!.trim(),
    endpoint: process.env.HRB_S3_ENDPOINT?.trim() || undefined,
    accessKeyId: process.env.HRB_S3_ACCESS_KEY_ID!.trim(),
    secretAccessKey: process.env.HRB_S3_SECRET_ACCESS_KEY!.trim(),
  };
}

function client(): S3Client {
  if (cachedClient) return cachedClient;
  const config = storageConfig();
  cachedClient = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: Boolean(config.endpoint),
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  return cachedClient;
}

function normalizeKey(value: string): string {
  const key = value.replace(/^\/+/, "").replace(/\\/g, "/");
  if (!key || key.includes("..") || key.length > 500) throw new Error("INVALID_STORAGE_KEY");
  return key;
}

export async function createPresignedUpload(input: {
  key: string;
  contentType: string;
  contentLength: number;
}): Promise<{
  key: string;
  uploadUrl: string;
  expiresInSeconds: number;
  requiredHeaders: Record<string, string>;
}> {
  if (!Number.isInteger(input.contentLength) || input.contentLength <= 0 || input.contentLength > MAX_OBJECT_BYTES) {
    throw new Error("INVALID_OBJECT_SIZE");
  }
  const config = storageConfig();
  const key = normalizeKey(input.key);
  const command = new PutObjectCommand({
    Bucket: config.bucket,
    Key: key,
    ContentType: input.contentType,
    ContentLength: input.contentLength,
    ServerSideEncryption: "AES256",
  });
  const expiresInSeconds = 300;
  const uploadUrl = await getSignedUrl(client(), command, { expiresIn: expiresInSeconds });
  return {
    key,
    uploadUrl,
    expiresInSeconds,
    requiredHeaders: {
      "Content-Type": input.contentType,
      "x-amz-server-side-encryption": "AES256",
    },
  };
}

export async function createPresignedDownload(keyValue: string): Promise<string> {
  const config = storageConfig();
  const key = normalizeKey(keyValue);
  return getSignedUrl(client(), new GetObjectCommand({ Bucket: config.bucket, Key: key }), { expiresIn: 300 });
}

export async function verifyStoredObject(input: {
  key: string;
  expectedContentType: string;
  expectedSize: number;
}): Promise<void> {
  const config = storageConfig();
  const key = normalizeKey(input.key);
  const result = await client().send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
  if (!result.ContentLength || result.ContentLength !== input.expectedSize) throw new Error("STORED_OBJECT_SIZE_MISMATCH");
  if (result.ContentType && result.ContentType !== input.expectedContentType) throw new Error("STORED_OBJECT_TYPE_MISMATCH");
  if (result.ServerSideEncryption !== "AES256" && result.ServerSideEncryption !== "aws:kms") {
    throw new Error("STORED_OBJECT_NOT_ENCRYPTED");
  }
}

export async function getStoredObjectBuffer(keyValue: string): Promise<Buffer> {
  const config = storageConfig();
  const key = normalizeKey(keyValue);
  const result = await client().send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
  if (!result.Body) throw new Error("STORED_OBJECT_EMPTY");

  const chunks: Buffer[] = [];
  for await (const chunk of result.Body as AsyncIterable<Uint8Array>) chunks.push(Buffer.from(chunk));
  const data = Buffer.concat(chunks);
  if (data.length === 0 || data.length > MAX_OBJECT_BYTES) throw new Error("INVALID_STORED_OBJECT_SIZE");
  return data;
}
