export const RECEIVABLE_AGING_BUCKETS = [
  "current",
  "1_30",
  "31_60",
  "61_90",
  "91_plus",
  "unknown",
] as const;

export type ReceivableAgingBucket = (typeof RECEIVABLE_AGING_BUCKETS)[number];

const bucketSet = new Set<string>(RECEIVABLE_AGING_BUCKETS);
const decimalPattern = /^\+?(?:\d+(?:\.\d+)?|\.\d+)$/;

export function parseVerifiedReceivableAmount(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized || !decimalPattern.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export function normalizeReceivableAgingBucket(value: unknown): ReceivableAgingBucket {
  return typeof value === "string" && bucketSet.has(value)
    ? value as ReceivableAgingBucket
    : "unknown";
}

export function summarizeReceivableAmounts(
  items: ReadonlyArray<{ outstandingAmount: unknown; bucket: unknown }>,
): {
  totalOutstanding: number | null;
  buckets: Record<ReceivableAgingBucket, number | null>;
  amountsComplete: boolean;
} {
  const buckets = Object.fromEntries(
    RECEIVABLE_AGING_BUCKETS.map(bucket => [bucket, 0]),
  ) as Record<ReceivableAgingBucket, number | null>;
  let totalOutstanding = 0;
  let amountsComplete = true;

  for (const item of items) {
    const bucket = normalizeReceivableAgingBucket(item.bucket);
    const amount = parseVerifiedReceivableAmount(item.outstandingAmount);
    if (amount === null) {
      buckets[bucket] = null;
      amountsComplete = false;
      continue;
    }
    totalOutstanding += amount;
    if (buckets[bucket] !== null) buckets[bucket] += amount;
  }

  return {
    totalOutstanding: amountsComplete ? totalOutstanding : null,
    buckets,
    amountsComplete,
  };
}
