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
  confirmation?: { requestId: string; status: string; confirmedAt: string };
};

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
      restored.confirmation?.requestId !== draft.confirmation?.requestId) {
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
    return { ...value, revision } as ScanDraft;
  } catch {
    store.removeItem(key);
    return null;
  }
}

export function discardScanDraft(store: LocalStore, tenantId: string, ownerKey: string): void {
  store.removeItem(scanDraftKey(tenantId, ownerKey));
}

