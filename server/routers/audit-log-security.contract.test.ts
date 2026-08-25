import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./auditLog.ts", import.meta.url), "utf8");

describe("audit-log security contract", () => {
  it("uses legal admission, admin RBAC and server-derived tenancy", () => {
    expect(source).toContain('admittedEnterpriseProcedure("admin", "admin")');
    expect(source).toContain("ctx.tenantId");
    expect(source).not.toContain('tenantId || "default"');
  });

  it("binds filters and fails closed instead of fabricating an empty log", () => {
    expect(source).not.toContain("sql.raw(");
    expect(source).not.toContain("if (!db) return []");
    expect(source).not.toMatch(/catch\s*\{\s*return\s*\[\]/);
    expect(source).toContain("requireDb(await getDb())");
  });
});
