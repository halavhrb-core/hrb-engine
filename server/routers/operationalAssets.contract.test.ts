import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { operationalAssetsRouter } from "./operationalAssets";

describe("operational assets API", () => {
  it("exposes list, create, update, import and movements, and no delete", () => {
    const procedures = Object.keys(operationalAssetsRouter._def.procedures);
    expect(procedures).toEqual(["list", "create", "update", "importCsv", "movements"]);
    const source = readFileSync(new URL("./operationalAssets.ts", import.meta.url), "utf8");
    expect(source).toContain('admittedEnterpriseProcedure("locations", "locations")');
    expect(source).toContain("canWriteAssets");
    expect(source).not.toMatch(/delete\s*:/i);
    expect(source).not.toContain("DELETE FROM asset_movements");
    expect(source).not.toContain("DELETE FROM assets");
  });
});
