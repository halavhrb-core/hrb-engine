/**
 * Guards the legal-data admission gate against both directions of regression.
 *
 * Opening the gate for the six logistics routers is the change that made the
 * platform visible to its owner, so two opposite mistakes now become expensive:
 *
 *   1. Re-closing a proven router, which returns every sector screen to the blank
 *      state the owner reported for weeks.
 *   2. Opening an unproven one, which converts a safe refusal into a live
 *      cross-tenant disclosure — the failure mode the gate exists to prevent.
 *
 * These assertions are on source text deliberately. The runtime behaviour is
 * covered by server/routers/sector-crosstenant.db.test.ts against a real
 * database; what is asserted here is the invariant that the two lists stay
 * disjoint and that the specific routers with unscoped SQL stay closed.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TENANT_PROVEN_PATH_PREFIXES } from "./trpc";

const source = readFileSync(join(import.meta.dirname, "trpc.ts"), "utf8");

function closedList(): string[] {
  const block = source.match(/const REAL_DATA_PATH_PREFIXES = \[([\s\S]*?)\];/);
  if (!block) throw new Error("REAL_DATA_PATH_PREFIXES not found");
  return [...block[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
}

describe("legal-data admission gate", () => {
  it("keeps the proven and closed lists disjoint", () => {
    const closed = closedList();
    for (const proven of TENANT_PROVEN_PATH_PREFIXES) {
      expect(closed).not.toContain(proven);
    }
  });

  it("admits exactly the routers covered by an executing cross-tenant database test", () => {
    // Every entry here is claimed by a named test file. Adding a prefix without a
    // test to match is what this assertion exists to stop: the gate's whole value
    // is that admission follows proof rather than intention.
    //
    //   sector-crosstenant.db.test.ts   customers dashboard drivers shipments trips vehicles
    //   finance-crosstenant.db.test.ts  accounting chartOfAccounts aiProviders apiKeys
    expect([...TENANT_PROVEN_PATH_PREFIXES].sort()).toEqual([
      "accounting.",
      "aiProviders.",
      "apiKeys.",
      "chartOfAccounts.",
      "customers.",
      "dashboard.",
      "drivers.",
      "shipments.",
      "trips.",
      "vehicles.",
    ]);
  });

  it("keeps the routers whose SQL has no tenant predicate closed", () => {
    // server/db.ts: getEmployees, getSpareParts and getInvoices all issue
    // `WHERE 1=1` with no tenant column. The legacy `spareparts` table has no
    // tenant_id column at all, so these cannot be opened by adding a test —
    // they can only be opened by rewriting the query.
    const closed = closedList();
    for (const path of ["employees.", "spareParts.", "invoices."]) {
      expect(closed).toContain(path);
    }
  });

  it("keeps the routers with unscoped or absent tenant predicates closed", () => {
    // hr issues three `WHERE 1=1` statements and projects one, so neither can be
    // admitted by adding a test — the queries have to be rewritten first.
    //
    // appModules, integrations and aiOrchestrator contain no tenant reference at
    // all, and aiOrchestrator additionally exposes publicProcedure endpoints.
    // Opening any of them would disclose every tenant's rows to any caller.
    const closed = closedList();
    for (const path of [
      "hr.",
      "projects.",
      "appModules.",
      "integrations.",
      "aiOrchestrator.",
    ]) {
      expect(closed).toContain(path);
    }
  });

  it("requires a cross-tenant database test to exist for every admitted router", () => {
    // The lists above are text; this checks the proof they cite is really present,
    // so deleting a test file cannot silently leave a router admitted.
    const sector = readFileSync(
      join(import.meta.dirname, "..", "routers", "sector-crosstenant.db.test.ts"),
      "utf8",
    );
    const finance = readFileSync(
      join(import.meta.dirname, "..", "routers", "finance-crosstenant.db.test.ts"),
      "utf8",
    );
    const proof = sector + finance;

    for (const prefix of TENANT_PROVEN_PATH_PREFIXES) {
      const router = prefix.replace(/\.$/, "");
      expect(proof).toContain(router);
    }

    // Both files must run against a real database rather than a stub, which is the
    // distinction that made these tests worth trusting in the first place.
    expect(sector).toContain("DATABASE_URL");
    expect(finance).toContain("DATABASE_URL");
  });

  it("still refuses a caller whose tenant is the placeholder", async () => {
    // resolveTenantId is called before the gate throws, so an account left on
    // 'default' is refused for a reason that names the real problem rather than
    // reporting a closed gate.
    const { resolveTenantId } = await import("./tenant");
    expect(() => resolveTenantId({ tenantId: "default" } as never)).toThrow();
    expect(() => resolveTenantId({ tenantId: "1" } as never)).toThrow();
    expect(() => resolveTenantId(null)).toThrow();
    expect(resolveTenantId({ tenantId: "burq-ghaith" } as never)).toBe("burq-ghaith");
  });
});
