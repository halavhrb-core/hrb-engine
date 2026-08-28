import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findDestructiveStatements, findSeedDataStatements } from "./testing/destructiveSql";

const migration = readFileSync(new URL("../drizzle/0053_retail_closure_evidence_immutability.sql", import.meta.url), "utf8");

describe("retail closure evidence immutability", () => {
  it("requires an evidence digest for every row promoted to observed truth", () => {
    expect(migration).toContain("retail_closure_observed_requires_evidence_ck");
    expect(migration).toContain("truth_status <> 'OBSERVED' OR evidence_hash IS NOT NULL");
    expect(migration).toContain("VALIDATE CONSTRAINT retail_closure_observed_requires_evidence_ck");
  });

  it("freezes the session and all operational evidence after verified close", () => {
    expect(migration).toContain("hrb_retail_closure_assert_parent_open");
    expect(migration).toContain("hrb_retail_closure_assert_session_mutable");
    expect(migration).toContain("v_status = 'CLOSED_VERIFIED'");
    expect(migration).toContain("OLD.status = 'CLOSED_VERIFIED'");
    for (const table of [
      "retail_closure_sites",
      "retail_closure_zones",
      "retail_closure_tasks",
      "retail_closure_observations",
      "retail_closure_discrepancies",
      "retail_closure_connector_receipts",
    ]) expect(migration).toContain(`'${table}'`);
    expect(migration).toContain("trg_retail_closure_sessions_immutable_after_close");
  });

  it("is additive and contains no seeded customer or business rows", () => {
    expect(findDestructiveStatements(migration)).toEqual([]);
    expect(findSeedDataStatements(migration)).toEqual([]);
    expect(migration).not.toMatch(/CREATE\s+DATABASE|CREATE\s+SCHEMA/i);
  });
});
