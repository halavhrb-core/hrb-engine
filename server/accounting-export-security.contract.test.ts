import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(process.cwd());
const source = readFileSync(
  resolve(root, "client/src/pages/sectors/AccountingExport.tsx"),
  "utf8",
);
const packageJson = JSON.parse(
  readFileSync(resolve(root, "package.json"), "utf8"),
) as { dependencies?: Record<string, string> };

describe("accounting spreadsheet export security", () => {
  it("does not ship the vulnerable SheetJS package", () => {
    expect(packageJson.dependencies?.xlsx).toBeUndefined();
    expect(source).not.toMatch(/import\(['"]xlsx['"]\)/);
  });

  it("neutralizes formula prefixes and emits UTF-8 CSV", () => {
    expect(source).toContain("/^[=+\\-@]/");
    expect(source).toContain("'\\ufeff'");
    expect(source).toContain("text/csv;charset=utf-8");
  });
});
