const FIXED_ASSET_CATEGORIES = new Set([
  "fixed_asset",
  "fixed_assets",
  "non_current_asset",
  "أصل ثابت",
  "أصول ثابتة",
]);

export function isExplicitFixedAssetAccount(account: {
  code?: unknown;
  category?: unknown;
}): boolean {
  if (account.code === "1210") return true;
  return typeof account.category === "string"
    && FIXED_ASSET_CATEGORIES.has(account.category.trim().toLocaleLowerCase("en"));
}

export function parseVerifiedFixedAssetBalance(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!/^-?(?:\d+|\d+\.\d+|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
