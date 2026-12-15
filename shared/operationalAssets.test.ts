import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  OPERATIONAL_ASSET_COUNT,
  assetUpdateDecision,
  canReadAssets,
  canWriteAssets,
  canonicalizeAssetInput,
  normalizeAssetNumber,
  parseAssetCsv,
  planAssetImport,
} from "./operationalAssets";

const root = resolve(import.meta.dirname, "..");
const migration = readFileSync(resolve(root, "drizzle/0072_operational_assets.sql"), "utf8");
const fixture = readFileSync(resolve(root, "fixtures/operational-assets-147.csv"), "utf8");

describe("operational assets", () => {
  it("creates the asset columns and keeps the movement log append-only", () => {
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS assets");
    for (const column of ["asset_number", "asset_type", "plate", "status", "location"]) {
      expect(migration).toContain(column);
    }
    expect(migration).toContain("CONSTRAINT assets_tenant_number_uq UNIQUE (tenant_id, asset_number)");
    expect(migration).toContain("BEFORE UPDATE OR DELETE ON asset_movements");
    expect(migration).toContain("asset_movements is append-only");
    expect(migration).not.toContain("DELETE FROM asset_movements");
    expect(migration).not.toContain("DELETE FROM assets");
  });

  it("imports the 147 synthetic assets and rejects a repeated number or plate", () => {
    const rows = parseAssetCsv(fixture);
    expect(rows).toHaveLength(OPERATIONAL_ASSET_COUNT);
    expect(new Set(rows.map(row => row.assetNumber)).size).toBe(OPERATIONAL_ASSET_COUNT);
    expect(new Set(rows.map(row => row.plate)).size).toBe(OPERATIONAL_ASSET_COUNT);
    const first = planAssetImport({ numbers: new Set(), plates: new Set() }, rows);
    expect(first.accepted).toHaveLength(OPERATIONAL_ASSET_COUNT);
    expect(first.rejected).toHaveLength(0);
    const again = planAssetImport(
      { numbers: new Set(rows.map(row => row.assetNumber)), plates: new Set(rows.flatMap(row => row.plate ? [row.plate] : [])) },
      rows,
    );
    expect(again.accepted).toHaveLength(0);
    expect(again.rejected).toHaveLength(OPERATIONAL_ASSET_COUNT);
    expect(again.rejected.every(item => item.reason === "DUPLICATE_NUMBER")).toBe(true);
    const duplicated = planAssetImport({ numbers: new Set(), plates: new Set() }, [rows[0], { ...rows[1], plate: rows[0].plate }]);
    expect(duplicated.accepted.map(row => row.assetNumber)).toEqual([rows[0].assetNumber]);
    expect(duplicated.rejected).toEqual([{ row: 3, assetNumber: rows[1].assetNumber, reason: "DUPLICATE_PLATE" }]);
  });

  it("canonicalizes a write the same way the CSV parser does", () => {
    const row = canonicalizeAssetInput({
      assetNumber: " ast-001 ",
      assetType: "  مركبة ",
      plate: " syn-plt-001 ",
      status: "ACTIVE",
      location: "  الرياض ",
    });
    expect(row).toEqual({
      assetNumber: "AST-001",
      assetType: "مركبة",
      plate: "SYN-PLT-001",
      status: "ACTIVE",
      location: "الرياض",
    });
    const plan = planAssetImport(
      { numbers: new Set(["AST-001"]), plates: new Set(["SYN-PLT-001"]) },
      [row],
    );
    expect(plan.accepted).toHaveLength(0);
    expect(plan.rejected[0]?.reason).toBe("DUPLICATE_NUMBER");
    const router = readFileSync(resolve(root, "server/routers/operationalAssets.ts"), "utf8");
    expect(router).toContain("canonicalizeAssetInput(input)");
  });

  it("reports an unchanged asset update before any write", () => {
    const current = { assetType: "مركبة", plate: "SYN-PLT-001", status: "ACTIVE" as const, location: "الرياض" };
    expect(assetUpdateDecision(current, { ...current, plate: " syn-plt-001 " })).toEqual({ changed: false });
    const moved = assetUpdateDecision(current, { ...current, location: "جدة" });
    expect(moved).toEqual({
      changed: true,
      next: { ...current, location: "جدة" },
      recordMovement: true,
    });
    const renamed = assetUpdateDecision(current, { ...current, assetType: "معدة" });
    expect(renamed.changed).toBe(true);
    if (renamed.changed) expect(renamed.recordMovement).toBe(false);
    const router = readFileSync(resolve(root, "server/routers/operationalAssets.ts"), "utf8");
    expect(router).toContain("if (!decision.changed) return { id: input.id, unchanged: true }");
    expect(router).toContain("if (decision.recordMovement)");
  });

  it("accepts definite-article headers and a quoted location comma", () => {
    const rows = parseAssetCsv('الرقم,النوع,اللوحة,الحالة,الموقع\nAST-9,مركبة,SYN-PLT-9,نشط,"الرياض, المستودع"\n');
    expect(rows).toEqual([{
      assetNumber: "AST-9",
      assetType: "مركبة",
      plate: "SYN-PLT-9",
      status: "ACTIVE",
      location: "الرياض, المستودع",
    }]);
  });

  it("folds Arabic-Indic digits so the asset number matches its Latin form", () => {
    expect(normalizeAssetNumber("ast-٠٠١")).toBe("AST-001");
    const plan = planAssetImport(
      { numbers: new Set(["AST-001"]), plates: new Set() },
      [canonicalizeAssetInput({ assetNumber: "AST-٠٠١", assetType: "مركبة", plate: null, status: "IDLE", location: "جدة" })],
    );
    expect(plan.rejected).toEqual([{ row: 2, assetNumber: "AST-001", reason: "DUPLICATE_NUMBER" }]);
  });

  it("lets a locations member read and only an admin write", () => {
    expect(canReadAssets("user", ["locations"])).toBe(true);
    expect(canReadAssets("user", ["accounting"])).toBe(false);
    expect(canWriteAssets("admin")).toBe(true);
    expect(canWriteAssets("user")).toBe(false);
  });
});
