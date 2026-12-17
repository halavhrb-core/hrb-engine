export const repairStates = {
  open: "مفتوح", diagnosing: "تشخيص", waiting_parts: "بانتظار القطع",
  in_progress: "قيد التنفيذ", completed: "اكتمل العمل", cancelled: "ملغى",
} as const;
export const reservationStates = {
  reserved: "محجوزة", issued: "مصروفة وفق سجل الحجز", released: "أُطلق الحجز", cancelled: "أُلغي الحجز",
} as const;
export const workshopPageSize = 10;
export const workshopLineLimit = 50;

export function workshopAccess(enabled: readonly string[], grants: readonly string[]) {
  const allowed = (module: string, role: string) => enabled.includes(module) && grants.includes(role);
  const fleet = allowed("logistics", "fleet");
  return {
    read: allowed("maintenance", "inventory") && enabled.includes("inventory"),
    fleet, assets: fleet && allowed("locations", "locations"),
    pricing: allowed("accounting", "accounting"),
  };
}

function requiredText(value: unknown) {
  if (typeof value !== "string" || !value.trim()) throw new Error("INVALID_WORKSHOP_FIELD");
  return value;
}
function identifier(value: unknown) {
  const text = requiredText(value);
  if (!/^[1-9]\d*$/.test(text)) throw new Error("INVALID_WORKSHOP_ID");
  return text;
}
function knownLabel(labels: Record<string, string>, key: unknown) {
  const value = requiredText(key);
  if (!Object.prototype.hasOwnProperty.call(labels, value)) throw new Error("INVALID_WORKSHOP_STATUS");
  return labels[value];
}
function riyals(raw: unknown, units: number) {
  if (typeof raw !== "string" || !/^\d{1,12}(?:\.\d{1,2})?$/.test(raw)) throw new Error("INVALID_PART_AMOUNT");
  const [whole, fraction = ""] = raw.split(".");
  const halalas = (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))) * BigInt(units);
  return `${halalas / 100n}.${String(halalas % 100n).padStart(2, "0")}`;
}

type Access = ReturnType<typeof workshopAccess>;
function partLine(raw: unknown, pricing: boolean) {
  if (!raw || typeof raw !== "object") throw new Error("INVALID_WORKSHOP_PART");
  const row = raw as Record<string, unknown>;
  const qty = row.quantity;
  if (typeof qty !== "number" || !Number.isSafeInteger(qty) || qty < 1) throw new Error("INVALID_WORKSHOP_QTY");
  return {
    id: identifier(row.id), part: row.name === null ? null : requiredText(row.name),
    quantity: qty, amount: pricing ? riyals(row.price, qty) : null,
    reservation: row.reservation === null ? null : knownLabel(reservationStates, row.reservation),
  };
}

export function workshopRow(raw: Record<string, unknown>, access: Access) {
  if (!access.read || !Array.isArray(raw.lines)) throw new Error("INVALID_WORKSHOP_RESULT");
  const plate = access.fleet && raw.plate !== null ? requiredText(raw.plate) : null;
  const assetCandidate = plate && access.assets && raw.asset_number !== null
    ? requiredText(raw.asset_number) : null;
  return {
    id: identifier(raw.id), number: requiredText(raw.work_order_number),
    state: knownLabel(repairStates, raw.status), plate, assetCandidate,
    lines: raw.lines.slice(0, workshopLineLimit).map(item => partLine(item, access.pricing)),
    moreLines: raw.lines.length > workshopLineLimit,
  };
}
