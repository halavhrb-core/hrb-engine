export const LABEL_COLORS = ["DARK_PINK", "BLUE", "YELLOW"] as const;
export type LabelColor = (typeof LABEL_COLORS)[number];
export type IdentifierType = "QR" | "BARCODE";

export type ScanDraft = {
  version: 1;
  tenantId: string;
  ownerKey: string;
  draftId: string;
  identifierType: IdentifierType;
  identifier: string;
  itemName: string;
  labelColor: LabelColor;
  updatedAt: string;
  confirmation?: { requestId: string; status: string; confirmedAt: string };
};

type LocalStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const identifierLimit = (type: IdentifierType) => type === "QR" ? 2048 : 256;

export function scanDraftKey(tenantId: string, ownerKey: string): string {
  return `hrb:onboarding:scan-draft:v1:${encodeURIComponent(tenantId)}:${encodeURIComponent(ownerKey.trim().toLowerCase())}`;
}

export function createScanDraft(input: Omit<ScanDraft, "version" | "draftId" | "updatedAt">, now = new Date(), id = crypto.randomUUID()): ScanDraft {
  const tenantId = input.tenantId.trim();
  const ownerKey = input.ownerKey.trim().toLowerCase();
  const identifier = input.identifier.trim();
  const itemName = input.itemName.trim();
  if (!tenantId || !ownerKey || itemName.length < 2 || itemName.length > 160 || identifier.length < 2 || identifier.length > identifierLimit(input.identifierType) || !LABEL_COLORS.includes(input.labelColor)) {
    throw new Error("INVALID_SCAN_DRAFT");
  }
  return { ...input, tenantId, ownerKey, identifier, itemName, version: 1, draftId: id, updatedAt: now.toISOString() };
}

export function saveScanDraft(store: LocalStore, draft: ScanDraft): void {
  store.setItem(scanDraftKey(draft.tenantId, draft.ownerKey), JSON.stringify(draft));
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
    return value as ScanDraft;
  } catch {
    store.removeItem(key);
    return null;
  }
}

export function discardScanDraft(store: LocalStore, tenantId: string, ownerKey: string): void {
  store.removeItem(scanDraftKey(tenantId, ownerKey));
}
