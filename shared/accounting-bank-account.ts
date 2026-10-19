const CASH_BANK_CATEGORIES = new Set([
  "bank",
  "banks",
  "cash",
  "cashbox",
  "بنك",
  "بنوك",
  "نقدية",
  "صندوق",
  "صناديق",
]);

export function isExplicitCashBankCategory(value: unknown): boolean {
  return typeof value === "string" && CASH_BANK_CATEGORIES.has(value.trim().toLocaleLowerCase("en"));
}

export function parseVerifiedAccountingBalance(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!/^-?(?:\d+|\d+\.\d+|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
