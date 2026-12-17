export const countLabels = {
  customers: "العملاء", invoices: "الفواتير", locations: "الفروع",
  vehicles: "المركبات", drivers: "السائقون", shipments: "الشحنات", trips: "الرحلات",
} as const;
export type CountKey = keyof typeof countLabels;

export function checkedCount(raw: unknown): number {
  if (typeof raw !== "number" && (typeof raw !== "string" || !/^\d+$/.test(raw))) {
    throw new Error("MISSING_AGGREGATE_COUNT");
  }
  const count = Number(raw);
  if (!Number.isSafeInteger(count) || count < 0) throw new Error("INVALID_AGGREGATE_COUNT");
  return count;
}

export function overviewRows(counts: Record<CountKey, number | null>) {
  const items: { label: string; count: number }[] = [];
  for (const key of Object.keys(countLabels) as CountKey[]) {
    const count = counts[key];
    if (count === null) continue;
    if (!Number.isSafeInteger(count) || count < 0) return undefined;
    items.push({ label: countLabels[key], count });
  }
  return items;
}
