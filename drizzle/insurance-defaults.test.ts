import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const schemaSource = readFileSync(new URL("./schema.ts", import.meta.url), "utf8");
const migrationSource = readFileSync(
  new URL("./0003_secure_insurance_defaults.sql", import.meta.url),
  "utf8",
);
const journalSource = readFileSync(new URL("./meta/_journal.json", import.meta.url), "utf8");

describe("insurance defaults migration", () => {
  it("keeps insurance opt-in in both schema and migration", () => {
    expect(schemaSource).toContain('insuranceActive: boolean("insuranceActive").default(false)');
    expect(schemaSource).toContain('isInsured: boolean("isInsured").default(false)');
    expect(schemaSource).toContain('insuranceValue: double("insuranceValue")');

    expect(migrationSource).toContain(
      "ALTER COLUMN `insuranceActive` SET DEFAULT false",
    );
    expect(migrationSource).toContain(
      "ALTER COLUMN `isInsured` SET DEFAULT false",
    );
    expect(migrationSource).toContain(
      "ALTER COLUMN `insuranceValue` DROP DEFAULT",
    );
    expect(journalSource).toContain('"tag": "0003_secure_insurance_defaults"');
  });

  it("does not rewrite existing insurance decisions", () => {
    expect(migrationSource).not.toMatch(/UPDATE\s+`?(shipments|transport_requests)`?/i);
  });
});
