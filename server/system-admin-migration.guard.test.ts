import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("system-admin tenant-scope migration guard", () => {
  it("applies the tenant-local keys in the canonical deployment sequence", () => {
    const deploy = read("scripts/deploy-canonical-safe.sh");
    const migration = read("drizzle/0036_tenant_scope_system_admin.sql");

    expect(deploy).toContain("drizzle/0036_tenant_scope_system_admin.sql");
    expect(migration).toContain("system_contracts_tenant_contract_uq");
    expect(migration).toContain("source_registry_tenant_source_uq");
    expect(migration).toContain("ON system_contracts (tenantid, contractid)");
    expect(migration).toContain("ON source_registry (tenant_id, source_id)");
  });
});
