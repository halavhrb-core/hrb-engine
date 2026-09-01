import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findDestructiveStatements, findSeedDataStatements } from "./testing/destructiveSql";

const migration = readFileSync(new URL("../drizzle/0051_supermarket_operational_closure.sql", import.meta.url), "utf8");
const closure = readFileSync(new URL("./routers/retailClosure.ts", import.meta.url), "utf8");
const controls = readFileSync(new URL("./routers/retailOperationalControls.ts", import.meta.url), "utf8");
const trpc = readFileSync(new URL("./_core/trpc.ts", import.meta.url), "utf8");
const openPathsStart = trpc.indexOf("const OPEN_PATHS");
const openPaths = trpc.slice(openPathsStart, trpc.indexOf("]);", openPathsStart) + 3);

describe("evidence-bound supermarket operational closure", () => {
  it("extends the canonical retail control plane without a parallel tenant or database", () => {
    expect(controls).toContain('import { retailClosureRouter } from "./retailClosure"');
    expect(controls).toContain("closure: retailClosureRouter");
    expect(closure).toContain("admittedTenantProcedure");
    expect(migration).toContain("retail_closure_sessions");
    expect(migration).not.toMatch(/CREATE\s+DATABASE/i);
    expect(migration).not.toMatch(/CREATE\s+SCHEMA/i);
    expect(findDestructiveStatements(migration)).toEqual([]);
    expect(findSeedDataStatements(migration)).toEqual([]);
  });

  it("exposes only opaque bootstrap resolution before authentication", () => {
    expect(trpc).toContain('"retailOperationalControls.closure.resolveBootstrap"');
    expect(closure).toContain("tenantIdExposed: false as const");
    expect(closure).toContain("requiresAuthentication: true as const");
    expect(closure).toContain("bootstrap_token_hash");
    expect(closure).not.toContain("hash(input.token)");
    expect(closure).toContain("sha(input.token)");
    expect(closure).toContain("rawTokenPersisted: false as const");
    expect(openPaths).not.toContain('"retailOperationalControls.closure.claimBootstrap"');
    expect(openPaths).not.toContain('"retailOperationalControls.closure.recordObservation"');
    expect(openPaths).not.toContain('"retailOperationalControls.closure.finalize"');
  });

  it("binds stores, warehouse and vehicles to canonical tenant-qualified entities", () => {
    expect(migration).toContain("REFERENCES branches(tenant_id, id)");
    expect(migration).toContain("REFERENCES warehouses(tenant_id, id)");
    expect(migration).toContain("REFERENCES vehicles(tenant_id, id)");
    expect(migration).toContain("canonical_link_status");
    expect(closure).toContain("TENANT_BRANCH_NOT_FOUND");
    expect(closure).toContain("TENANT_WAREHOUSE_NOT_FOUND");
    expect(closure).toContain("TENANT_VEHICLE_NOT_FOUND");
  });

  it("splits physical work into deterministic zones and suppresses duplicate tasks and observations", () => {
    for (const value of ["COLD_ROOM", "FREEZER", "BEVERAGES", "AISLE", "BAY", "SHELF", "WAREHOUSE_BIN", "CASHIER", "VEHICLE_CARGO"]) {
      expect(migration).toContain(`'${value}'`);
    }
    for (const team of ["COLD_CHAIN", "BEVERAGES", "SHELF_GROCERY", "WAREHOUSE", "CASHIER_POS", "ACCOUNTING_RECONCILIATION", "VEHICLE_DELIVERY", "EVIDENCE_REVIEW"]) {
      expect(migration).toContain(`'${team}'`);
    }
    expect(migration).toContain("retail_closure_tasks_tenant_task_uq");
    expect(migration).toContain("retail_closure_observations_dedupe_uq");
    expect(closure).toContain("ON CONFLICT (tenant_id,closure_id,task_key) DO NOTHING");
    expect(closure).toContain("ON CONFLICT (tenant_id,closure_id,observation_key) DO NOTHING");
    expect(closure).toContain("duplicateSuppressed");
  });

  it("never upgrades guesses into observed truth and requires evidence for physical or machine observations", () => {
    expect(migration).toContain("'OBSERVED','DERIVED','REVIEW_REQUIRED'");
    expect(closure).toContain("EVIDENCE_HASH_REQUIRED_FOR_OBSERVED_PHYSICAL_OR_MACHINE_SOURCE");
    expect(closure).toContain("truthAuthority: \"EVIDENCE_ONLY\" as const");
    expect(closure).toContain("autoResolved: 0 as const");
    expect(closure).toContain("sourceReferencePersisted: false as const");
    expect(migration).not.toMatch(/bytea\b/i);
    expect(migration).not.toMatch(/media_url|video_url|image_url|stream_url/i);
  });

  it("detects negative-zero, negative stock and physical/inventory mismatches without fabricating quantities", () => {
    expect(closure).toContain("isNegativeZeroDisplay");
    expect(closure).toContain("ACCOUNTING_NEGATIVE_ZERO");
    expect(closure).toContain("NEGATIVE_STOCK");
    expect(closure).toContain("COUNT_MISMATCH");
    expect(closure).toContain("Math.abs(physicalQty - inventoryQty)");
    expect(closure).not.toMatch(/Math\.random\(\).*quantity|fake.*quantity|mock.*quantity/i);
  });

  it("requests targeted hidden-stock evidence instead of forcing a full rescan", () => {
    expect(closure).toContain("requestHiddenStockEvidence");
    expect(closure).toContain("VERIFY_HIDDEN_STOCK");
    expect(closure).toContain("requestFullRescan: false as const");
    expect(closure).toContain("TARGETED_ZONE_EVIDENCE_NOT_APPLICABLE");
  });

  it("requires real read-health evidence from approved read-only connectors before verified close", () => {
    expect(migration).toContain("retail_closure_connector_receipts");
    expect(migration).toContain("'READ_OK','DEGRADED','FAILED'");
    expect(closure).toContain("APPROVED_READ_ONLY");
    expect(closure).toContain("health_status === \"READ_OK\"");
    expect(closure).toContain("CONNECTOR_NOT_APPROVED_READ_ONLY");
    expect(closure).toContain("providerSecretStored: false as const");
  });

  it("fails closed until cutoff, canonical sites, tasks, sources, connectors and discrepancies all pass", () => {
    for (const gate of ["sourceCutoff", "sites", "tasks", "sources", "connectors", "discrepancies"]) {
      expect(closure).toContain(`${gate}:`);
    }
    expect(closure).toContain("canClose: Object.values(gates).every(Boolean)");
    expect(closure).toContain("RETAIL_CLOSURE_GATES_NOT_SATISFIED");
    expect(closure).toContain("status='CLOSED_VERIFIED'");
  });
});