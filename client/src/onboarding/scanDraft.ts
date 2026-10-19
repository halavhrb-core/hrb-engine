export const LABEL_COLORS = ["DARK_PINK", "BLUE", "YELLOW"] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];
export type IdentifierType = "QR" | "BARCODE";

export type ScanDraft = {
  version: 1;
  tenantId: string;
  ownerKey: string;
  draftId: string;
  revision: number;
  identifierType: IdentifierType;
  identifier: string;
  itemName: string;
  labelColor: LabelColor;
  updatedAt: string;
  confirmation?: {
    requestId: string;
    status: string;
    confirmedAt: string;
    verifiedAt?: string;
    resultReference?: string;
  };
};

export type ReviewSafePrefill = {
  requestId: string;
  identifierType: string;
  status: string;
  resultReference?: string | null;
  itemDraft: { displayName: string; labelColor: LabelColor } | null;
};

export type ReceiptReadbackState = "NO_RECEIPT" | "MATCHED" | "MISSING" | "CONFLICT";

type LocalStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type ScanDraftInput = Omit<ScanDraft, "version" | "draftId" | "updatedAt" | "revision"> & { revision?: number };

export const identifierLimit = (type: IdentifierType) => type === "QR" ? 2048 : 256;

export function scanDraftKey(tenantId: string, ownerKey: string): string {
  return `hrb:onboarding:scan-draft:v1:${encodeURIComponent(tenantId)}:${encodeURIComponent(ownerKey.trim().toLowerCase())}`;
}

export function createScanDraft(input: ScanDraftInput, now = new Date(), id = crypto.randomUUID()): ScanDraft {
  const tenantId = input.tenantId.trim();
  const ownerKey = input.ownerKey.trim().toLowerCase();
  const identifier = input.identifier.trim();
  const itemName = input.itemName.trim();
  if (!tenantId || !ownerKey || itemName.length < 2 || itemName.length > 160 || identifier.length < 2 || identifier.length > identifierLimit(input.identifierType) || !LABEL_COLORS.includes(input.labelColor)) {
    throw new Error("INVALID_SCAN_DRAFT");
  }
  const revision = Number.isInteger(input.revision) && input.revision > 0 ? input.revision : 1;
  return { ...input, tenantId, ownerKey, identifier, itemName, revision, version: 1, draftId: id, updatedAt: now.toISOString() };
}

export function saveScanDraft(store: LocalStore, draft: ScanDraft): void {
  store.setItem(scanDraftKey(draft.tenantId, draft.ownerKey), JSON.stringify(draft));
}

export function updateScanDraft(
  previous: ScanDraft | null,
  input: Omit<ScanDraft, "version" | "draftId" | "updatedAt" | "revision" | "confirmation">,
  now = new Date(),
  id = crypto.randomUUID(),
): ScanDraft {
  const next = createScanDraft({ ...input, revision: (previous?.revision || 0) + 1 }, now, previous?.draftId || id);
  const unchanged = Boolean(previous &&
    previous.tenantId === next.tenantId && previous.ownerKey === next.ownerKey &&
    previous.identifierType === next.identifierType && previous.identifier === next.identifier &&
    previous.itemName === next.itemName && previous.labelColor === next.labelColor);
  return unchanged && previous?.confirmation ? { ...next, confirmation: previous.confirmation } : next;
}

export function saveScanDraftWithReadback(store: LocalStore, draft: ScanDraft): ScanDraft {
  saveScanDraft(store, draft);
  const restored = loadScanDraft(store, draft.tenantId, draft.ownerKey);
  if (!restored || restored.draftId !== draft.draftId || restored.revision !== draft.revision ||
      restored.identifierType !== draft.identifierType || restored.identifier !== draft.identifier ||
      restored.itemName !== draft.itemName || restored.labelColor !== draft.labelColor ||
      JSON.stringify(restored.confirmation) !== JSON.stringify(draft.confirmation)) {
    throw new Error("LOCAL_DRAFT_READBACK_MISMATCH");
  }
  return restored;
}

export function loadScanDraft(store: LocalStore, tenantId: string, ownerKey: string): ScanDraft | null {
  const key = scanDraftKey(tenantId, ownerKey);
  const raw = store.getItem(key);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<ScanDraft>;
    if (value.version !== 1 || value.tenantId !== tenantId.trim() || value.ownerKey !== ownerKey.trim().toLowerCase() ||
        !value.draftId || !value.updatedAt || (value.identifierType !== "QR" && value.identifierType !== "BARCODE") ||
        typeof value.identifier !== "string" || value.identifier.length < 2 || value.identifier.length > identifierLimit(value.identifierType) ||
        typeof value.itemName !== "string" || value.itemName.length < 2 || value.itemName.length > 160 ||
        !LABEL_COLORS.includes(value.labelColor as LabelColor)) throw new Error("INVALID_SCAN_DRAFT");
    const revision = Number.isInteger(value.revision) && Number(value.revision) > 0 ? Number(value.revision) : 1;
    const rawConfirmation = value.confirmation;
    let confirmation: ScanDraft["confirmation"];
    if (rawConfirmation !== undefined) {
      if (!rawConfirmation || typeof rawConfirmation.requestId !== "string" || !rawConfirmation.requestId ||
          typeof rawConfirmation.status !== "string" || !rawConfirmation.status ||
          typeof rawConfirmation.confirmedAt !== "string" || !rawConfirmation.confirmedAt ||
          (rawConfirmation.verifiedAt !== undefined && (typeof rawConfirmation.verifiedAt !== "string" || !rawConfirmation.verifiedAt)) ||
          (rawConfirmation.resultReference !== undefined && (typeof rawConfirmation.resultReference !== "string" || !rawConfirmation.resultReference))) {
        throw new Error("INVALID_SCAN_DRAFT_CONFIRMATION");
      }
      confirmation = rawConfirmation;
    }
    const { confirmation: _storedConfirmation, ...base } = value;
    return { ...base, revision, ...(confirmation ? { confirmation } : {}) } as ScanDraft;
  } catch {
    store.removeItem(key);
    return null;
  }
}

export function reconcileScanDraftReceipt(
  draft: ScanDraft,
  records: ReviewSafePrefill[],
  now = new Date(),
): { draft: ScanDraft; state: ReceiptReadbackState } {
  const receipt = draft.confirmation;
  if (!receipt) return { draft, state: "NO_RECEIPT" };
  const record = records.find(item => item.requestId === receipt.requestId);
  if (!record) return { draft, state: "MISSING" };
  const matches = record.identifierType === draft.identifierType && Boolean(record.itemDraft) &&
    record.itemDraft?.displayName === draft.itemName && record.itemDraft?.labelColor === draft.labelColor &&
    typeof record.status === "string" && record.status.length > 0;
  if (!matches) {
    return {
      draft: { ...draft, revision: draft.revision + 1, updatedAt: now.toISOString(), confirmation: undefined },
      state: "CONFLICT",
    };
  }
  const resultReference = record.resultReference || undefined;
  const changed = receipt.status !== record.status || receipt.resultReference !== resultReference || !receipt.verifiedAt;
  if (!changed) return { draft, state: "MATCHED" };
  return {
    draft: {
      ...draft,
      revision: draft.revision + 1,
      updatedAt: now.toISOString(),
      confirmation: { ...receipt, status: record.status, resultReference, verifiedAt: now.toISOString() },
    },
    state: "MATCHED",
  };
}

export function discardScanDraft(store: LocalStore, tenantId: string, ownerKey: string): void {
  store.removeItem(scanDraftKey(tenantId, ownerKey));
}

