import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { customerRecognitionRouter } from "./customerRecognition";

describe("customer recognition API", () => {
  it("recognizes locally and never calls Wathq or a government lookup", () => {
    expect(Object.keys(customerRecognitionRouter._def.procedures)).toEqual([
      "status",
      "recognize",
      "saveSummary",
      "addManualActivity",
    ]);
    const source = readFileSync(new URL("./customerRecognition.ts", import.meta.url), "utf8");
    expect(source).toContain("governmentLookupPerformed: false");
    expect(source).toContain("wathqRegistrationPerformed: false");
    expect(source).not.toMatch(/fetch\(|wathq\.sa|api\.wathq/i);
    expect(source).toContain("identifier_hash");
    expect(source).not.toContain("identifier_raw");
  });
});
