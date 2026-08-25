import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("../drizzle/0028_owner_renter_domain.sql", import.meta.url),
  "utf8",
);

function occurrences(needle: string): number {
  return migration.split(needle).length - 1;
}

describe("0028 owner/renter migration contract", () => {
  it("contains one atomic migration and one definition per domain table", () => {
    expect(occurrences("BEGIN;")).toBe(1);
    expect(occurrences("COMMIT;")).toBe(1);
    for (const table of [
      "real_estate_parties",
      "real_estate_properties",
      "real_estate_units",
      "property_ownerships",
      "real_estate_leases",
    ]) {
      expect(occurrences(`CREATE TABLE IF NOT EXISTS ${table}`)).toBe(1);
    }
  });

  it("never persists plaintext identity, mobile, title, or contract reference columns", () => {
    expect(migration).toContain("identity_ref_hash");
    expect(migration).toContain("evidence_ref_hash");
    expect(migration).toContain("contract_ref_hash");
    expect(migration).not.toMatch(/\bnational_id\b/i);
    expect(migration).not.toMatch(/\biqama\b/i);
    expect(migration).not.toMatch(/\bmobile_number\b/i);
    expect(migration).not.toMatch(/\bcontract_number\b/i);
    expect(migration).not.toMatch(/\btitle_deed_number\b/i);
  });

  it("requires privileged evidence before verified/certified state", () => {
    expect(migration).toContain("real_estate_parties_verification_ck");
    expect(migration).toContain("verification_evidence_hash");
    expect(migration).toContain("verified_by");
    expect(migration).toContain("verified_at");
    expect(migration).toContain("real_estate_leases_certification_ck");
    expect(migration).toContain("certification_evidence_hash");
    expect(migration).toContain("certified_by");
    expect(migration).toContain("certified_at");
  });

  it("allows ACTIVE only for a certified Ejar contract", () => {
    expect(migration).toContain("real_estate_leases_active_certified_ck");
    expect(migration).toContain("lease_status <> 'ACTIVE'");
    expect(migration).toContain("contract_source = 'EJAR'");
    expect(migration).toContain("certification_status = 'CERTIFIED'");
  });
});
