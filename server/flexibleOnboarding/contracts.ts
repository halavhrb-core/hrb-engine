import { createHash, randomBytes, randomUUID } from "node:crypto";

export const FLEXIBLE_MODES = ["CREATE_FROM_ZERO", "GUIDED_STOCK_FILL", "SMART_MIGRATION_LAYER"] as const;
export type FlexibleMode = (typeof FLEXIBLE_MODES)[number];
export const FLEXIBLE_SECTORS = ["SPARE_PARTS", "GROCERY", "GENERIC_INVENTORY"] as const;
export type FlexibleSector = (typeof FLEXIBLE_SECTORS)[number];
export const MATCH_CONFIDENCES = ["EXACT_MATCH", "HIGH_CONFIDENCE", "REVIEW_REQUIRED", "NO_MATCH"] as const;
export type MatchConfidence = (typeof MATCH_CONFIDENCES)[number];
export const MAX_CHUNK_ROWS = 1000;
export const MAX_CHUNK_BYTES = 10 * 1024 * 1024;

export function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
}
export function sha256(value: unknown): string { return createHash("sha256").update(typeof value === "string" ? value : stableJson(value)).digest("hex"); }
export function normalized(value: unknown): string { return typeof value === "string" ? value.trim().replace(/\s+/g, " ").toUpperCase() : ""; }

export type MatchCandidate = { id: string; primary: string; secondary?: string | null; barcode?: string | null; name?: string | null; brand?: string | null };
export function matchIdentity(input: { primary?: string; secondary?: string; barcode?: string; name?: string; brand?: string }, candidates: readonly MatchCandidate[]) {
  const primary = normalized(input.primary); const secondary = normalized(input.secondary); const barcode = normalized(input.barcode);
  const exact = candidates.filter((candidate) => (barcode && normalized(candidate.barcode) === barcode) || (primary && normalized(candidate.primary) === primary && (!secondary || normalized(candidate.secondary) === secondary)));
  if (exact.length === 1) return { confidence: "EXACT_MATCH" as const, candidate: exact[0]!, candidates: exact };
  if (exact.length > 1) return { confidence: "REVIEW_REQUIRED" as const, candidate: null, candidates: exact };
  const high = candidates.filter((candidate) => primary && normalized(candidate.primary) === primary || (normalized(input.name) && normalized(candidate.name) === normalized(input.name) && normalized(input.brand) && normalized(candidate.brand) === normalized(input.brand)));
  if (high.length === 1) return { confidence: "HIGH_CONFIDENCE" as const, candidate: high[0]!, candidates: high };
  if (high.length > 1) return { confidence: "REVIEW_REQUIRED" as const, candidate: null, candidates: high };
  return { confidence: "NO_MATCH" as const, candidate: null, candidates: [] as MatchCandidate[] };
}

export function createOneTimeMigrationPass() {
  const token = `hrbmp_${randomBytes(24).toString("base64url")}`;
  return { passId: randomUUID(), token, tokenHash: sha256(token), tokenHint: token.slice(-6), expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString() };
}
export function validateChunk(input: { ordinal: number; recordCount: number; byteCount: number; payloadHash: string }) {
  if (!Number.isInteger(input.ordinal) || input.ordinal < 1) throw new Error("INVALID_CHUNK_ORDINAL");
  if (!Number.isInteger(input.recordCount) || input.recordCount < 0 || input.recordCount > MAX_CHUNK_ROWS) throw new Error("CHUNK_RECORD_LIMIT");
  if (!Number.isInteger(input.byteCount) || input.byteCount < 0 || input.byteCount > MAX_CHUNK_BYTES) throw new Error("CHUNK_BYTE_LIMIT");
  if (!/^[a-f0-9]{64}$/i.test(input.payloadHash)) throw new Error("INVALID_CHUNK_HASH");
  return true;
}
