import {
  inventoryItemIdFromResultReference,
  isStoredPrefillItemDraft,
  type StoredPrefillItemDraft,
} from "./prefillInventory.ts";

const PREFILL_RECEIPT_STATUSES = new Set([
  "PREFILL_PENDING_CONFIRMATION",
  "SOURCE_PENDING",
  "PREFILLED",
  "CONFIRMED",
  "REJECTED",
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ReviewSafePrefillReceipt = {
  requestId: string;
  identifierType: "QR" | "BARCODE";
  status: string;
  resultReference: string | null;
  itemDraft: StoredPrefillItemDraft;
  createdAt: unknown;
  reviewedAt: unknown;
};

/**
 * Maps a database row to the only receipt shape exposed to onboarding clients.
 * Raw identifiers and their hashes have no output field. Corrupt rows fail closed.
 */
export function toReviewSafePrefillReceipt(row: unknown): ReviewSafePrefillReceipt | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const item = row as Record<string, unknown>;
  const requestId = typeof item.request_id === "string" ? item.request_id : "";
  const identifierType = item.identifier_type;
  const status = typeof item.status === "string" ? item.status : "";
  if (!UUID_PATTERN.test(requestId) || (identifierType !== "QR" && identifierType !== "BARCODE") ||
      !PREFILL_RECEIPT_STATUSES.has(status) || !isStoredPrefillItemDraft(item.item_draft)) return null;

  let resultReference: string | null = null;
  if (item.result_reference != null) {
    if (typeof item.result_reference !== "string") return null;
    try {
      inventoryItemIdFromResultReference(item.result_reference);
    } catch {
      return null;
    }
    resultReference = item.result_reference;
  }

  return {
    requestId,
    identifierType,
    status,
    resultReference,
    itemDraft: {
      displayName: item.item_draft.displayName.trim(),
      labelColor: item.item_draft.labelColor,
    },
    createdAt: item.created_at ?? null,
    reviewedAt: item.confirmed_at ?? null,
  };
}
