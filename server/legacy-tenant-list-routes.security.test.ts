import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");

function routeBlock(name: "employees" | "spareParts" | "invoices", next: string): string {
  const start = source.indexOf(`  ${name}: router({`);
  const end = source.indexOf(next, start);
  expect(start, `${name} route must remain registered`).toBeGreaterThanOrEqual(0);
  expect(end, `${name} route boundary must remain discoverable`).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("legacy list surfaces are admitted and tenant-isolated", () => {
  it("removes the unscoped database getters from the live router", () => {
    expect(source).not.toContain("getEmployees(");
    expect(source).not.toContain("getSpareParts(");
    expect(source).not.toContain("getInvoices(");
  });

  it.each([
    ["employees", "\n\n  spareParts: router({", 'admittedEnterpriseProcedure("hr", "hr")'],
    ["spareParts", "\n\n  invoices: router({", 'admittedEnterpriseProcedure("inventory", "inventory")'],
    ["invoices", "\n\n  trips: tripsRouter", 'admittedEnterpriseProcedure("accounting", "accounting")'],
  ] as const)("%s list fails closed and injects the server tenant", (name, next, procedure) => {
    const block = routeBlock(name, next);
    expect(block).toContain(`list: ${procedure}`);
    expect(block).toContain("ctx.tenantId");
    expect(block).toContain("tenant_id");
    expect(block).not.toContain("publicProcedure");
    expect(block).not.toContain("admittedTenantProcedure");
    expect(block).not.toMatch(/WHERE\s+1\s*=\s*1/i);
  });

  it("preserves tenant equality on the invoice-to-customer join", () => {
    const block = routeBlock("invoices", "\n\n  trips: tripsRouter");
    expect(block).toContain("c.tenant_id = i.tenant_id");
  });
});
