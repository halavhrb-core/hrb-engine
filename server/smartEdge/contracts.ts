import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";

/**
 * HRB Smart Edge is a customer-installed acquisition boundary. It never receives
 * an HRB tenant id from a local source: the server binds an authenticated edge to
 * one tenant, and every submitted envelope is checked against that binding.
 * Camera/NVR connectors keep media URLs and credentials locally and submit only
 * derived metadata plus evidence hashes through the signed batch channel.
 */
export const SMART_EDGE_SECTORS = [
  "SPARE_PARTS",
  "GROCERY",
  "LOGISTICS",
  "MANUFACTURING",
  "AGRICULTURE",
] as const;

export const SMART_EDGE_SOURCE_KINDS = [
  "POSTGRESQL_READ_ONLY",
  "EXPORT_FOLDER",
  "CSV_EXPORT",
  "JSON_EXPORT",
  "CAMERA_ONVIF",
  "CAMERA_RTSP",
  "NVR_EXPORT",
] as const;

export const SMART_EDGE_CONNECTION_STATES = [
  "PENDING_APPROVAL",
  "APPROVED",
  "SUSPENDED",
  "REVOKED",
] as const;

export const smartEdgeRegistrationSchema = z.object({
  edgeLabel: z.string().trim().min(3).max(128),
  sectorCode: z.enum(SMART_EDGE_SECTORS),
  sourceKind: z.enum(SMART_EDGE_SOURCE_KINDS),
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/i),
  devicePublicKey: z.string().trim().min(32).max(2048),
  requestedBranches: z.array(z.string().trim().min(1).max(128)).min(1).max(100),
  consentReference: z.string().trim().min(8).max(256),
});

export const smartEdgeRecordSchema = z.object({
  externalId: z.string().trim().min(1).max(255),
  entityType: z.string().trim().min(1).max(64),
  rawPayload: z.record(z.string(), z.unknown()),
  occurredAt: z.string().datetime().optional(),
  sourceCursor: z.string().trim().min(1).max(512),
});

export const smartEdgeBatchSchema = z.object({
  edgeId: z.string().uuid(),
  sectorCode: z.enum(SMART_EDGE_SECTORS),
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/i),
  sequence: z.number().int().positive(),
  checkpoint: z.object({
    sourceCursor: z.string().trim().min(1).max(512),
    observedAt: z.string().datetime(),
  }),
  records: z.array(smartEdgeRecordSchema).min(1).max(1_000),
});

export type SmartEdgeRegistration = z.infer<typeof smartEdgeRegistrationSchema>;
export type SmartEdgeRecord = z.infer<typeof smartEdgeRecordSchema>;
export type SmartEdgeBatch = z.infer<typeof smartEdgeBatchSchema>;

export type SmartEdgeRegistrationResult = {
  edgeId: string;
  connectionState: "PENDING_APPROVAL";
  edgeCredential: string;
  credentialHint: string;
};

/** Stable JSON is required for replay protection across local restarts. */
export function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().map(key => `${JSON.stringify(key)}:${stableJson(object[key])}`).join(",")}}`;
}

export function sha256(value: unknown): string {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

export function newEdgeId(): string {
  return randomUUID();
}

export function createEdgeCredential(): { value: string; hash: string; hint: string } {
  const value = `hrb_edge_${randomUUID().replaceAll("-", "")}${randomUUID().replaceAll("-", "")}`;
  return { value, hash: createHash("sha256").update(value, "utf8").digest("hex"), hint: value.slice(-4) };
}

export function batchFingerprint(batch: SmartEdgeBatch): string {
  return sha256({
    edgeId: batch.edgeId,
    sectorCode: batch.sectorCode,
    sourceFingerprint: batch.sourceFingerprint,
    sequence: batch.sequence,
    checkpoint: batch.checkpoint,
    records: batch.records,
  });
}

export function isReadOnlySql(statement: string): boolean {
  const normalized = statement.trim().replace(/\/\*[\s\S]*?\*\//g, "").replace(/--[^\n]*/g, "").trim().toUpperCase();
  return /^(SELECT|WITH)\b/.test(normalized)
    && !/\b(INSERT|UPDATE|DELETE|MERGE|ALTER|DROP|CREATE|GRANT|REVOKE|COPY|CALL|DO|VACUUM|ANALYZE|TRUNCATE|LOCK)\b/.test(normalized);
}
