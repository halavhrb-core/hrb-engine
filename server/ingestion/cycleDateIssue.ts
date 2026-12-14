// Shared validation for manual and imported crop cycles. No network or database access.
export function cycleDateIssue(plantedAt: unknown, expectedHarvestAt: unknown): string | null {
  const valid = (value: unknown) => {
    if (value === undefined || value === null) return true;
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split("-").map(Number);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
  };
  if (!valid(plantedAt)) return "INVALID_PLANTING_DATE";
  if (!valid(expectedHarvestAt)) return "INVALID_HARVEST_DATE";
  if (typeof plantedAt === "string" && typeof expectedHarvestAt === "string" && expectedHarvestAt < plantedAt) return "EXPECTED_HARVEST_BEFORE_PLANTING";
  return null;
}
