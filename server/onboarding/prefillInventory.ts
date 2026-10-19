export const PREFILL_LABEL_COLORS = ["DARK_PINK", "BLUE", "YELLOW"] as const;

export type PrefillLabelColor = typeof PREFILL_LABEL_COLORS[number];
export type StoredPrefillItemDraft = { displayName: string; labelColor: PrefillLabelColor };

export class PrefillInventoryTransitionError extends Error {
  readonly code:
    | "PREFILL_NOT_APPROVED"
    | "ITEM_DRAFT_REQUIRED"
    | "PREFILL_ITEM_RESULT_REFERENCE_INVALID"
    | "PREFILL_ITEM_RESULT_MISSING"
    | "PREFILL_ITEM_CREATION_CONFLICT";

  constructor(code: PrefillInventoryTransitionError["code"]) {
    super(code);
    this.name = "PrefillInventoryTransitionError";
    this.code = code;
  }
}

export function isStoredPrefillItemDraft(value: unknown): value is StoredPrefillItemDraft {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const draft = value as Record<string, unknown>;
  return typeof draft.displayName === "string" && draft.displayName.trim().length >= 2 &&
    draft.displayName.trim().length <= 160 &&
    PREFILL_LABEL_COLORS.includes(draft.labelColor as PrefillLabelColor);
}

export function inventoryItemResultReference(itemId: number): string {
  if (!Number.isSafeInteger(itemId) || itemId <= 0) throw new Error("INVALID_INVENTORY_ITEM_ID");
  return `inventory-item:${itemId}`;
}

export function inventoryItemIdFromResultReference(reference: string | null): number | null {
  if (reference === null) return null;
  const match = /^inventory-item:([1-9]\d*)$/.exec(reference);
  if (!match) throw new PrefillInventoryTransitionError("PREFILL_ITEM_RESULT_REFERENCE_INVALID");
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id)) throw new PrefillInventoryTransitionError("PREFILL_ITEM_RESULT_REFERENCE_INVALID");
  return id;
}

export function decidePrefillInventoryCreation(input: {
  status: string;
  hasItemDraft: boolean;
  resultReference: string | null;
  requestedSku: string;
  existingItem?: { id: number; sku: string | null } | null;
}) {
  if (input.status !== "CONFIRMED") {
    throw new PrefillInventoryTransitionError("PREFILL_NOT_APPROVED");
  }
  if (!input.hasItemDraft) {
    throw new PrefillInventoryTransitionError("ITEM_DRAFT_REQUIRED");
  }
  const itemId = inventoryItemIdFromResultReference(input.resultReference);
  if (itemId === null) return { action: "CREATE" as const, itemId: null };
  if (!input.existingItem || input.existingItem.id !== itemId) {
    throw new PrefillInventoryTransitionError("PREFILL_ITEM_RESULT_MISSING");
  }
  if (input.existingItem.sku !== input.requestedSku) {
    throw new PrefillInventoryTransitionError("PREFILL_ITEM_CREATION_CONFLICT");
  }
  return { action: "REUSE" as const, itemId };
}
