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

  it("admits exactly the six routers covered by the cross-tenant database test", () => {
    expect([...TENANT_PROVEN_PATH_PREFIXES].sort()).toEqual([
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

  it("keeps the untested financial and administrative routers closed", () => {
    const closed = closedList();
    for (const path of [
      "accounting.",
      "chartOfAccounts.",
      "hr.",
      "projects.",
      "appModules.",
      "integrations.",
      "aiProviders.",
      "aiOrchestrator.",
      "apiKeys.",
    ]) {
      expect(closed).toContain(path);
    }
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
