/**
 * Guards the legal-data admission gate against both directions of regression.
 *
 * Admitting a namespace is evidence-based: an executing PostgreSQL test must
 * prove tenant-scoped reads/writes before the namespace can leave the blanket
 * legacy close list.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TENANT_PROVEN_PATH_PREFIXES } from "./trpc";

const source = readFileSync(join(import.meta.dirname, "trpc.ts"), "utf8");

function closedList(): string[] {
  const block = source.match(/const REAL_DATA_PATH_PREFIXES = \[([\s\S]*?)\];/);
  if (!block) throw new Error("REAL_DATA_PATH_PREFIXES not found");
  return [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

describe("legal-data admission gate", () => {
  it("keeps the proven and closed lists disjoint", () => {
    const closed = closedList();
    for (const proven of TENANT_PROVEN_PATH_PREFIXES)
      expect(closed).not.toContain(proven);
  });

  it("admits exactly the routers covered by executing cross-tenant database tests", () => {
    expect([...TENANT_PROVEN_PATH_PREFIXES].sort()).toEqual([
      "accounting.",
      "aiProviders.",
      "apiKeys.",
      "chartOfAccounts.",
      "contextMap.",
      "contracts.",
      "customers.",
      "dashboard.",
      "dlq.",
      "drivers.",
      "hr.",
      "ilm.",
      "integrations.",
      "invoices.",
      "projects.",
      "reliability.",
      "security.",
      "sensitiveData.",
      "shipments.",
      "trips.",
      "vehicles.",
    ]);
  });

  it("keeps genuinely legacy unscoped routers closed", () => {
    const closed = closedList();
    for (const path of [
      "employees.",
      "spareParts.",
      "appModules.",
      "aiOrchestrator.",
      "sourceStore.",
      "refreshPipeline.",
    ]) {
      expect(closed).toContain(path);
    }
    expect(closed).not.toContain("hr.");
  });

  it("requires a real-database proof file for every admitted router", () => {
    const sector = readFileSync(
      join(
        import.meta.dirname,
        "..",
        "routers",
        "sector-crosstenant.db.test.ts",
      ),
      "utf8",
    );
    const finance = readFileSync(
      join(
        import.meta.dirname,
        "..",
        "routers",
        "finance-crosstenant.db.test.ts",
      ),
      "utf8",
    );
    const hr = readFileSync(
      join(import.meta.dirname, "..", "routers", "hr-operational.db.test.ts"),
      "utf8",
    );
    const systemAdmin = readFileSync(
      join(import.meta.dirname, "..", "system-admin-crosstenant.db.test.ts"),
      "utf8",
    );
    const projects = readFileSync(
      join(import.meta.dirname, "..", "routers", "projects-crosstenant.db.test.ts"),
      "utf8",
    );
    const invoices = readFileSync(
      join(import.meta.dirname, "..", "routers", "invoices-crosstenant.db.test.ts"),
      "utf8",
    );
    const integrations = readFileSync(
      join(import.meta.dirname, "..", "routers", "integrations.connection.db.test.ts"),
      "utf8",
    );
    const proof = sector + finance + hr + systemAdmin + projects + invoices + integrations;

    for (const prefix of TENANT_PROVEN_PATH_PREFIXES) {
      const router = prefix.replace(/\.$/, "");
      expect(proof).toContain(router);
    }

    expect(sector).toContain("DATABASE_URL");
    expect(finance).toContain("DATABASE_URL");
    expect(hr).toContain("DATABASE_URL");
    expect(systemAdmin).toContain("DATABASE_URL");
    expect(projects).toContain("DATABASE_URL");
    expect(invoices).toContain("DATABASE_URL");
    expect(integrations).toContain("DATABASE_URL");
  });

  it("matches the mounted ingestion path and keeps incomplete source storage closed", () => {
    expect(source).toContain('"ingestion."');
    expect(closedList()).toContain("sourceStore.");
    expect(closedList()).toContain("refreshPipeline.");
  });

  it("still refuses a caller whose tenant is the placeholder", async () => {
    const { resolveTenantId } = await import("./tenant");
    expect(() => resolveTenantId({ tenantId: "default" } as never)).toThrow();
    expect(() => resolveTenantId({ tenantId: "1" } as never)).toThrow();
    expect(() => resolveTenantId(null)).toThrow();
    expect(resolveTenantId({ tenantId: "burq-ghaith" } as never)).toBe(
      "burq-ghaith",
    );
  });
});