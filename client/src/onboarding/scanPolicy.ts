import { identifierLimit, type IdentifierType } from "./scanDraft.ts";

export const SCAN_IMAGE_MAX_BYTES = 12 * 1024 * 1024;
export const SCAN_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

const LINEAR_FORMATS = new Set([
  "ean_13", "ean_8", "code_128", "code_39", "upc_a", "upc_e",
]);

export type ScanCandidate = { value: string; type: IdentifierType };

export function scanTypeFromFormat(format?: string): IdentifierType | null {
  if (format === "qr_code") return "QR";
  return format && LINEAR_FORMATS.has(format) ? "BARCODE" : null;
}

export function normalizeScanCandidate(rawValue: string, type: IdentifierType): ScanCandidate {
  const value = rawValue.trim();
  if (value.length < 2 || value.length > identifierLimit(type)) throw new Error("INVALID_SCAN_CANDIDATE");
  return { value, type };
}

export function scanImageRejection(file: { type: string; size: number }): "UNSUPPORTED_IMAGE_TYPE" | "IMAGE_TOO_LARGE" | null {
  if (!SCAN_IMAGE_TYPES.includes(file.type as (typeof SCAN_IMAGE_TYPES)[number])) return "UNSUPPORTED_IMAGE_TYPE";
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > SCAN_IMAGE_MAX_BYTES) return "IMAGE_TOO_LARGE";
  return null;
}

export class ScanConsensus {
  private key = "";
  private hits = 0;
  private readonly requiredHits: number;

  constructor(requiredHits = 2) {
    if (!Number.isInteger(requiredHits) || requiredHits < 1) throw new Error("INVALID_SCAN_CONSENSUS");
    this.requiredHits = requiredHits;
  }

  accept(candidate: ScanCandidate): ScanCandidate | null {
    const key = `${candidate.type}:${candidate.value}`;
    if (key !== this.key) {
      this.key = key;
      this.hits = 1;
    } else {
      this.hits++;
    }
    return this.hits >= this.requiredHits ? candidate : null;
  }

  reset(): void {
    this.key = "";
    this.hits = 0;
  }
}
