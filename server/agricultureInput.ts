type DateInput = { plantedAt?: unknown; expectedHarvestAt?: unknown };
type InputIssue = { code: string; field: string };

/** Validate the length after uppercasing, which can expand a code. */
export function farmCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return code && code.length <= 128 ? code : null;
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) {
    return false;
  }
  const day = new Date(value + "T00:00:00Z");
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;
}

export function cropDateIssue({ plantedAt, expectedHarvestAt }: DateInput): InputIssue | null {
  if (plantedAt !== undefined && !isDate(plantedAt)) {
    return { field: "plantedAt", code: "INVALID_PLANTING_DATE" };
  }
  if (expectedHarvestAt !== undefined && !isDate(expectedHarvestAt)) {
    return { field: "expectedHarvestAt", code: "INVALID_HARVEST_DATE" };
  }
  if (plantedAt !== undefined && expectedHarvestAt !== undefined && expectedHarvestAt < plantedAt) {
    return { field: "expectedHarvestAt", code: "HARVEST_BEFORE_PLANTING" };
  }
  return null;
}

/** Only mutate mapped input, never the raw record used for the intake checksum. */
export function normalizeFarmIntake(entity: string, mapped: Record<string, unknown>): InputIssue[] {
  if (entity !== "FARM_FIELD" && entity !== "CROP_CYCLE") return [];
  const issues: InputIssue[] = [];
  for (const field of entity === "FARM_FIELD" ? ["fieldCode"] : ["fieldCode", "cycleCode"]) {
    const code = farmCode(mapped[field]);
    if (!code) issues.push({ field, code: "INVALID_AGRICULTURE_CODE" });
    else mapped[field] = code;
  }
  if (entity === "CROP_CYCLE") {
    const issue = cropDateIssue(mapped);
    if (issue) issues.push(issue);
  }
  return issues;
}
