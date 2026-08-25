import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const migration = readFileSync(join(root, "drizzle/0041_onboarding_tenant_integrity.sql"), "utf8");
const workspace = readFileSync(join(root, "pnpm-workspace.yaml"), "utf8");
const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as Record<string, unknown>;

const tenantTables = [
  "business_activation_journeys",
  "business_prefill_requests",
  "business_role_templates",
  "business_passports",
  "source_mirror_connections",
  "compliance_credentials",
  "business_onboarding_audit_log",
  "tenant_sector_template_configs",
  "tenant_setup_progress",
];

describe("onboarding database and supply-chain integrity", () => {
  it("binds every onboarding table to the canonical tenant table", () => {
    for (const table of tenantTables) {
      expect(migration).toContain(`ALTER TABLE ${table}`);
      expect(migration).toMatch(new RegExp(`${table}[^;]+FOREIGN KEY \\(tenant_id\\)[^;]+REFERENCES tenants\\(id\\)`, "s"));
    }
  });

  it("binds setup evidence to a source and intake batch from the same tenant", () => {
    expect(migration).toContain("FOREIGN KEY (tenant_id, source_mirror_connection_id)");
    expect(migration).toContain("REFERENCES source_mirror_connections(tenant_id, connection_id)");
    expect(migration).toContain("FOREIGN KEY (tenant_id, intake_batch_id)");
    expect(migration).toContain("REFERENCES intake_batches(tenant_id, batch_id)");
  });

  it("keeps pnpm patches and overrides in the configuration pnpm 10 reads", () => {
    expect(packageJson.pnpm).toBeUndefined();
    expect(workspace).toContain("patchedDependencies:");
    expect(workspace).toContain("wouter@3.7.1: patches/wouter@3.7.1.patch");
    expect(workspace).toContain("overrides:");
    expect(workspace).toContain('"tailwindcss>nanoid": "3.3.7"');
  });
});
