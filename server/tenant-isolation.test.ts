import { describe, expect, it } from "vitest";
import type { User } from "../drizzle/schema";
import { resolveTenantId } from "./routers/_helpers";

function userWithTenant(tenantId: string | null): User {
  return { tenantId } as User;
}

describe("tenant isolation helper", () => {
  it("keeps only the explicit legacy default mapping", () => {
    expect(resolveTenantId(userWithTenant("default"))).toBe(1);
  });

  it("fails closed when tenant identity is missing", () => {
    expect(() => resolveTenantId(userWithTenant(null))).toThrow(
      "مرجع المؤسسة مفقود من الجلسة",
    );
    expect(() => resolveTenantId(userWithTenant(""))).toThrow(
      "مرجع المؤسسة مفقود من الجلسة",
    );
    expect(() => resolveTenantId(userWithTenant("   "))).toThrow(
      "مرجع المؤسسة مفقود من الجلسة",
    );
  });

  it("accepts a positive numeric tenant reference", () => {
    expect(resolveTenantId(userWithTenant("42"))).toBe(42);
    expect(resolveTenantId(userWithTenant(" 7 "))).toBe(7);
  });

  it("fails closed for tenant codes or malformed references", () => {
    expect(() => resolveTenantId(userWithTenant("BURQ"))).toThrow("مرجع المؤسسة في الجلسة غير صالح");
    expect(() => resolveTenantId(userWithTenant("0"))).toThrow("مرجع المؤسسة في الجلسة غير صالح");
    expect(() => resolveTenantId(userWithTenant("1 OR 1=1"))).toThrow("مرجع المؤسسة في الجلسة غير صالح");
  });

  it("rejects unsafe integer tenant references", () => {
    expect(() => resolveTenantId(userWithTenant("999999999999999999999"))).toThrow(
      "مرجع المؤسسة في الجلسة خارج النطاق المسموح",
    );
  });
});
