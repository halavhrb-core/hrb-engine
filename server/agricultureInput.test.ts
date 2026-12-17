import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cropDateIssue, farmCode, normalizeFarmIntake } from "./agricultureInput";

describe("Agriculture manual and mapped input", () => {
  it("uses the same canonical codes for fields and cycles", () => {
    const field = { fieldCode: " plot-a " };
    const cycle = { fieldCode: "Plot-a", cycleCode: " موسم-a " };
    assert.deepEqual(normalizeFarmIntake("FARM_FIELD", field), []);
    assert.deepEqual(normalizeFarmIntake("CROP_CYCLE", cycle), []);
    assert.equal(field.fieldCode, "PLOT-A");
    assert.equal(cycle.fieldCode, farmCode(" PLOT-a"));
    assert.equal(cycle.cycleCode, "موسم-A");
  });

  it("checks the storage limit after case conversion", () => {
    assert.equal(farmCode("a".repeat(128)), "A".repeat(128));
    for (const fieldCode of [" ", 1, null, "ß".repeat(65)]) {
      assert.equal(farmCode(fieldCode), null);
      assert.equal(normalizeFarmIntake("FARM_FIELD", { fieldCode })[0].field, "fieldCode");
    }
    assert.equal(normalizeFarmIntake("CROP_CYCLE", { fieldCode: "a" })[0].field, "cycleCode");
  });

  it("allows partial, same-day and leap-day dates", () => {
    for (const dates of [
      {},
      { plantedAt: "2026-01-01" },
      { expectedHarvestAt: "2026-01-01" },
      { plantedAt: "2028-02-29", expectedHarvestAt: "2028-02-29" },
      { plantedAt: "2026-12-31", expectedHarvestAt: "2027-01-01" },
    ]) {
      assert.equal(cropDateIssue(dates), null);
      assert.deepEqual(normalizeFarmIntake("CROP_CYCLE", { fieldCode: "a", cycleCode: "b", ...dates }), []);
    }
  });

  it("rejects reversed harvest dates before staging approval and at apply", () => {
    const dates = { plantedAt: "2026-10-01", expectedHarvestAt: "2026-09-30" };
    const issue = { field: "expectedHarvestAt", code: "HARVEST_BEFORE_PLANTING" };
    assert.deepEqual(cropDateIssue(dates), issue);
    assert.deepEqual(normalizeFarmIntake("CROP_CYCLE", { fieldCode: "a", cycleCode: "b", ...dates }), [issue]);
  });

  it("does not let PostgreSQL reinterpret invalid or relative dates", () => {
    for (const day of [null, 123, "tomorrow", "0000-01-01", "2026-02-29", "2026-04-31", "2026-2-5"]) {
      assert.equal(cropDateIssue({ plantedAt: day })?.field, "plantedAt");
      assert.equal(cropDateIssue({ expectedHarvestAt: day })?.field, "expectedHarvestAt");
    }
  });
});
