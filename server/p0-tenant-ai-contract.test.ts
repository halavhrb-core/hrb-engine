import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveTenantId } from "./_core/tenant";

describe("P0 tenant and PostgreSQL contract", () => {
  it("rejects missing and legacy tenant identifiers", () => {
    expect(() => resolveTenantId(null)).toThrow();
    expect(() => resolveTenantId({ tenantId: "1" } as never)).toThrow();
  });

  it("uses the authenticated user tenant", () => {
    expect(resolveTenantId({ tenantId: "tenant-a" } as never)).toBe("tenant-a");
  });

  it("contains no legacy MySQL or fixed tenant query in P0 routers", () => {
    const content = ["server/routers/aiProviders.ts", "server/routers/integrations.ts"]
      .map(path => readFileSync(path, "utf8")).join("\n");
    expect(content).not.toMatch(/tenant_id\s*=\s*1|tenantId\s*:\s*1|DATE_SUB\s*\(|CONCAT\s*\(/i);
    expect(content).not.toContain("Buffer.from(rawKey).toString(\"base64\")");
    expect(content).toContain("resolveTenantId(ctx.user)");
  });
});
