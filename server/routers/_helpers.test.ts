import { describe, expect, it } from "vitest";
import type { User } from "../../drizzle/schema";
import { resolveTenantId } from "./_helpers";

function userWithTenant(tenantId: string | null | undefined): User {
  return { tenantId } as User;
}

describe("resolveTenantId", () => {
  it("accepts a positive safe integer tenant assigned to the session", () => {
    expect(resolveTenantId(userWithTenant("42"))).toBe(42);
  });

  it.each([undefined, null, "", " ", "default", "0", "-1", "1.5", "1 OR 1=1"])(
    "fails closed for an invalid tenant reference: %s",
    tenantId => {
      expect(() => resolveTenantId(userWithTenant(tenantId))).toThrowError(
        "مرجع المؤسسة في الجلسة غير صالح",
      );
    },
  );

  it("rejects tenant identifiers outside JavaScript's safe integer range", () => {
    expect(() =>
      resolveTenantId(userWithTenant("9007199254740992")),
    ).toThrowError("مرجع المؤسسة في الجلسة خارج النطاق المسموح");
  });
});
