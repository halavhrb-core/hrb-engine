import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function source(file: string): string {
  return readFileSync(new URL(file, import.meta.url), "utf8");
}

describe("merged merchant pages preserve legal admission and financial truth", () => {
  it("restricts document search to admitted tenants with document permission", () => {
    const code = source("./routers/documents.ts");
    expect(code).toContain('admittedEnterpriseProcedure("documents", "documents")');
    expect(code).toContain("const tenantId = resolveTenantId(ctx.user)");
    expect(code).toContain("WHERE tenant_id=${tenantId}");
    expect(code).toContain("LIMIT ${input.limit}");
    expect(code).not.toContain("publicProcedure");
  });

  it("limits payment-request reads to admitted accounting roles and tenant-matched joins", () => {
    const code = source("./routers/retailPurchaseWorkflow.ts");
    const start = code.indexOf("  listPaymentRequests:");
    const end = code.indexOf("  declareShiftClose:", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const block = code.slice(start, end);
    expect(block).toContain('admittedEnterpriseProcedure("accounting", "accounting")');
    expect(block).toContain("WHERE p.tenant_id=${ctx.tenantId}");
    expect(block).toContain("r.tenant_id=p.tenant_id");
    expect(block).toContain("q.tenant_id=r.tenant_id");
    expect(block).toContain("s.tenant_id=q.tenant_id");
    expect(block).not.toContain("admittedTenantProcedure.query");
    expect(block).not.toContain("publicProcedure");
  });

  it("does not present a partial payment-request list as all supplier liabilities", () => {
    const page = source("../client/src/pages/accounting/Payables.tsx");
    expect(page).toContain("طلبات دفع الموردين");
    expect(page).toContain("ولا يمثل كشفًا شاملًا لأرصدة الدائنين");
  });
});
