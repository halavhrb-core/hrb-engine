import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function source(path: string) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

describe("support bridge source contract", () => {
  const router = source("server/routers/supportBridge.ts");
  const migration = source("drizzle/0057_support_bridge.sql");

  it("registers one canonical router and route namespace", () => {
    const registry = source("server/routers.ts");
    expect(registry).toContain('import { supportBridgeRouter } from "./routers/supportBridge"');
    expect(registry).toContain("supportBridge: supportBridgeRouter");
  });

  it("derives subscriber tenant scope from the signed session", () => {
    expect(router).toContain("tenantProcedure");
    expect(router).toContain("assertTenant");
    expect(router).not.toMatch(/tenantId:\s*z\.string/);
    expect(migration).toContain("tenant_id varchar(64) NOT NULL REFERENCES tenants(id)");
  });

  it("keeps screen media peer-to-peer and signals short lived", () => {
    expect(router).toContain('screenMediaStored: false');
    expect(router).toContain("HRB_SUPPORT_ICE_SERVERS_JSON");
    expect(migration).toContain("support_signals_payload_size_chk");
    expect(migration).toContain("expires_at timestamptz NOT NULL");
    expect(migration).not.toMatch(/screen_(?:image|video|recording)|media_blob/i);
  });

  it("requires subscriber consent and supports immediate revocation", () => {
    expect(router).toContain("approveSession:");
    expect(router).toContain("revokeSession:");
    expect(router).toContain("approved_capabilities");
    expect(router).toContain("consent_expires_at");
    expect(router).toContain("UPDATE support_actions SET status = 'CANCELLED'");
  });

  it("never stores a raw device installation identifier", () => {
    expect(router).toContain("installationHash(");
    expect(migration).toContain("installation_hash char(64)");
    expect(migration).not.toContain("installation_id");
  });
});
