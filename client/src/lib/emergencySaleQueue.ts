export type EmergencySaleSource = "MOBILE_CAMERA" | "KEYBOARD_WEDGE_SCANNER" | "MANUAL";
export type EmergencyPaymentMethod = "CASH" | "MADA" | "CARD" | "OTHER";
export type QueuedEmergencySaleLine = {
  sector: "inventory" | "grocery" | "spare_parts";
  itemId: number;
  quantity: number;
};

export type QueuedEmergencySale = {
  version: 1;
  saleRef: string;
  tenantId: string;
  userId: number;
  branchId: number;
  warehouseId?: number;
  cashDrawerRef: string;
  sourceKind: EmergencySaleSource;
  paymentMethod: EmergencyPaymentMethod;
  lines: QueuedEmergencySaleLine[];
  occurredAt: string;
  queuedAt: string;
  attemptCount: number;
  lastError?: string;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function normalizePart(value: string | number) {
  return encodeURIComponent(String(value).trim());
}

export function emergencySaleQueueKey(input: Pick<QueuedEmergencySale, "tenantId" | "userId" | "branchId" | "cashDrawerRef">) {
  return [
    "hrb",
    "pocket-pos",
    "pending-sales",
    normalizePart(input.tenantId),
    normalizePart(input.userId),
    normalizePart(input.branchId),
    normalizePart(input.cashDrawerRef),
  ].join(":");
}

function isQueue(value: unknown): value is QueuedEmergencySale[] {
  return Array.isArray(value) && value.every(entry => {
    if (!entry || typeof entry !== "object") return false;
    const sale = entry as Partial<QueuedEmergencySale>;
    return sale.version === 1
      && typeof sale.saleRef === "string" && sale.saleRef.length >= 8
      && typeof sale.tenantId === "string" && sale.tenantId.length > 0
      && typeof sale.userId === "number"
      && typeof sale.branchId === "number"
      && typeof sale.cashDrawerRef === "string" && sale.cashDrawerRef.length >= 2
      && typeof sale.occurredAt === "string" && !Number.isNaN(Date.parse(sale.occurredAt))
      && Array.isArray(sale.lines) && sale.lines.length > 0;
  });
}

export function readEmergencySaleQueue(storage: StorageLike, key: string): QueuedEmergencySale[] {
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const value: unknown = JSON.parse(raw);
    return isQueue(value) ? value : [];
  } catch {
    return [];
  }
}

export function enqueueEmergencySale(storage: StorageLike, sale: QueuedEmergencySale): QueuedEmergencySale[] {
  const key = emergencySaleQueueKey(sale);
  const existing = readEmergencySaleQueue(storage, key);
  const next = existing.some(entry => entry.saleRef === sale.saleRef)
    ? existing
    : [...existing, sale];
  storage.setItem(key, JSON.stringify(next));
  return next;
}

export function replaceEmergencySaleQueue(storage: StorageLike, key: string, entries: QueuedEmergencySale[]) {
  if (entries.length === 0) {
    storage.removeItem(key);
    return;
  }
  storage.setItem(key, JSON.stringify(entries));
}

export function queuedSaleForRetry(sale: QueuedEmergencySale, error: string): QueuedEmergencySale {
  return {
    ...sale,
    attemptCount: sale.attemptCount + 1,
    lastError: error.slice(0, 180),
  };
}
