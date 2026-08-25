import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

describe("real-data admission combines tenancy, legal gate, and RBAC", () => {
  it("defines the admitted enterprise boundary in fail-closed order", () => {
    const trpc = source("./_core/trpc.ts");
    const start = trpc.indexOf("export function admittedEnterpriseProcedure");
    const end = trpc.indexOf("export const adminProcedure", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const block = trpc.slice(start, end);
    expect(block).toContain(".use(requireUser)");
    expect(block).toContain(".use(requireTenant)");
    expect(block).toContain(".use(requireLegalAdmission)");
    expect(block).toContain("assertEnterpriseAccess");
  });

  it.each([
    ["accounting", "./routers/accounting.ts"],
    ["chart of accounts", "./routers/chartOfAccounts.ts"],
    ["customers", "./routers/customers.ts"],
    ["inventory", "./routers/inventory.ts"],
    ["owner/renter", "./routers/ownerRenter.ts"],
  ])("%s data uses the combined boundary", (_name, path) => {
    const code = source(path);
    expect(code).toContain("admittedEnterpriseProcedure");
    expect(code).not.toContain("admittedTenantProcedure");
  });

  it("keeps verification and Ejar certification behind platform owner authority", () => {
    const code = source("./routers/ownerRenter.ts");
    expect(code).toContain("verifyParty: platformOwnerProcedure");
    expect(code).toContain("certifyAndActivateLease: platformOwnerProcedure");
    expect(code).not.toMatch(/createParty:[\s\S]*?verificationStatus:/);
    expect(code).not.toMatch(/createLease:[\s\S]*?certificationStatus:/);
  });
});
