import { cropDateIssue, farmCode } from "./agricultureInput.ts";

// A bounded, offline proof for Task 23. This does not confer tenant membership,
// execute SQL, or establish a physical planting or harvest. Use one verifier
// per synthetic run. Never use its in-memory replay set as a production lock.
type Row = Record<string, unknown>;

function row(value: unknown): Row {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("INVALID_RECORD");
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) throw new Error("INVALID_RECORD");
  return value as Row;
}

function positiveId(value: unknown): asserts value is number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    throw new Error("INVALID_ID");
  }
}

function canonicalCode(value: unknown): asserts value is string {
  if (typeof value !== "string" || farmCode(value) !== value || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw new Error("INVALID_CODE");
  }
}

export function createSyntheticCropVerifier() {
  const receipts = new Set<string>();
  return function prove(tenantId: number, input: unknown) {
    positiveId(tenantId);
    const data = row(input);
    if (data.contractVersion !== "hrb.sector-value-proof.v1" ||
        data.sector !== "AGRICULTURE" || data.synthetic !== true) {
      throw new Error("SYNTHETIC_AGRICULTURE_ONLY");
    }
    const field = row(data.field);
    const cycle = row(data.cycle);
    if (field.tenant_id !== tenantId || cycle.tenant_id !== tenantId) {
      throw new Error("TENANT_MISMATCH");
    }
    positiveId(field.id);
    positiveId(cycle.id);
    if (field.is_active !== true || cycle.field_id !== field.id) {
      throw new Error("ACTIVE_FIELD_REQUIRED");
    }
    canonicalCode(field.field_code);
    canonicalCode(cycle.cycle_code);
    if (cycle.cultivation_mode !== "SEASONAL" && cycle.cultivation_mode !== "CONTINUOUS") {
      throw new Error("INVALID_MODE");
    }
    if (typeof cycle.crop_type !== "string" || cycle.crop_type.trim().length < 2 ||
        cycle.crop_type.length > 128 || cycle.crop_type.trim() !== cycle.crop_type ||
        /[\u0000-\u001f\u007f]/u.test(cycle.crop_type)) {
      throw new Error("INVALID_CROP");
    }
    // Both dates are required for this proof even if intake accepts a draft.
    if (cycle.planted_at == null || cycle.expected_harvest_at == null) {
      throw new Error("PLAN_DATES_REQUIRED");
    }
    const issue = cropDateIssue({
      plantedAt: cycle.planted_at,
      expectedHarvestAt: cycle.expected_harvest_at,
    });
    if (issue) throw new Error(issue.code);

    // Bind both unique identities from the same tenant. Reject a re-labelled
    // row and a re-numbered code. Failed validation must not spend a receipt.
    const keys = [JSON.stringify([tenantId, cycle.id]), JSON.stringify([tenantId, cycle.cycle_code])];
    if (keys.some(key => receipts.has(key))) throw new Error("CYCLE_REPLAY");
    if (receipts.size >= 2048) throw new Error("SYNTHETIC_RUN_FULL");
    for (const key of keys) receipts.add(key);
    return {
      status: "PROVED_SYNTHETIC", sector: "AGRICULTURE",
      stages: ["ACTIVE_FIELD", "CROP_CYCLE", "HARVEST_PLAN"],
      harvestObserved: false, databaseVerified: false, customerDataWritten: false,
    } as const;
  };
}
