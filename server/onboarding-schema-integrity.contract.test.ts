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
    // pnpm 10.4.1 enforces package.pnpm overrides; CI also verifies the frozen graph with audit.
    const pnpm = packageJson.pnpm as { overrides: Record<string, string> };
    expect(pnpm.overrides).toMatchObject({ "proxy-addr": "2.0.8", "tinypool": "2.1.2", "axios": "1.20.0" });
    expect(packageJson.overrides).toBeUndefined();
    expect(workspace).toContain("patchedDependencies:");
    expect(workspace).toContain("wouter@3.7.1: patches/wouter@3.7.1.patch");
    expect(workspace).not.toMatch(/^overrides:/m);
    expect(pnpm.overrides["tailwindcss>nanoid"]).toBe("3.3.18");
  });
});
