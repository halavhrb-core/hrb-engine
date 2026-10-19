const TAX_LIABILITY_CATEGORIES = new Set([
  "vat_payable",
  "vat_output",
  "tax_liability",
  "ضريبة مستحقة",
  "ضريبة القيمة المضافة المستحقة",
]);

export function isExplicitTaxLiabilityAccount(account: {
  code?: unknown;
  category?: unknown;
}): boolean {
  if (account.code === "2120") return true;
  return typeof account.category === "string"
    && TAX_LIABILITY_CATEGORIES.has(account.category.trim().toLocaleLowerCase("en"));
}

export function parseVerifiedTaxLedgerBalance(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!/^-?(?:\d+|\d+\.\d+|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
