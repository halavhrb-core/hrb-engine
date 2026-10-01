import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(path, "utf8");

describe("owner smart read layer contract", () => {
  it("keeps a tenant-bound, expiring, hashed and single-use handoff", () => {
    const migration = source("drizzle/0043_owner_smart_read_layer.sql");
    const router = source("server/routers/ownerSmartRead.ts");
    expect(migration).toContain("token_hash char(64) NOT NULL UNIQUE");
    expect(migration).toContain("FOREIGN KEY (tenant_id, connection_id)");
    expect(migration).toContain("source_mirror_connections_tenant_connection_uq");
    expect(migration).toContain("owner_source_handoffs_tenant_handoff_uq");
    expect(migration).toContain("ON DELETE RESTRICT");
    expect(router).toContain("OWNER_SOURCE_HANDOFF_EXPIRED");
    expect(router).toContain("status='CONSUMED'");
    expect(router).toContain("status='REVOKED'");
    expect(router).toContain("WHERE tenant_id=${ctx.tenantId}");
  });

  it("allows only declared read domains and refuses source write-back", () => {
    const router = source("server/routers/ownerSmartRead.ts");
    expect(router).toContain('"INVENTORY", "ACCOUNTING", "ADMINISTRATION"');
    expect(router).toContain("SOURCE_MIRROR_NOT_READ_ONLY");
    expect(router).toContain("readOnly: true");
    expect(router).toContain("writeBackEnabled: false");
    expect(router).toContain("CONNECTOR_NOT_CONFIGURED");
    expect(router).not.toContain("INSERT INTO journal_entries");
    expect(router).not.toContain("INSERT INTO payments");
  });

  it("wires the owner link only through the guarded settings surface", () => {
    const app = source("client/src/App.tsx");
    const rbac = source("server/auth/rbac.ts");
    const settings = source("client/src/pages/Settings.tsx");
    const ui = source("client/src/pages/OwnerSmartReadPage.tsx");
    expect(app).toContain("owner/connect-source");
    expect(rbac).toContain('"/owner/connect-source": "settings"');
    expect(settings).toContain("ربط بيانات المؤسسة");
    expect(ui).toContain("لا تضع كلمة المرور");
    expect(ui).toContain("Write-back=OFF");
  });
});
