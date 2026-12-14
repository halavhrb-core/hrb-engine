import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  OPERATIONAL_ASSET_COUNT,
  canReadAssets,
  canWriteAssets,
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

  it("lets a locations member read and only an admin write", () => {
    expect(canReadAssets("user", ["locations"])).toBe(true);
    expect(canReadAssets("user", ["accounting"])).toBe(false);
    expect(canWriteAssets("admin")).toBe(true);
    expect(canWriteAssets("user")).toBe(false);
  });
});
