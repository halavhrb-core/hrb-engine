import { describe, expect, it } from "vitest";
import {
  isTenantAdminRole,
  resolveTenantAuthorizationRole,
} from "./tenantAdminRole.ts";

describe("isTenantAdminRole", () => {
  it("accepts explicit elevated roles from the active tenant membership", () => {
    for (const role of ["admin", "tenant_admin", "owner", "business_owner", " OWNER "]) {
      expect(isTenantAdminRole(role), role).toBe(true);
    }
  });

  it("rejects ordinary, absent and malformed tenant membership roles", () => {
    for (const role of ["member", "viewer", "", "platform_owner", null, undefined, 1]) {
      expect(isTenantAdminRole(role), String(role)).toBe(false);
    }
  });
});

describe("resolveTenantAuthorizationRole", () => {
  it("does not let a global admin replace an ordinary tenant membership", () => {
    expect(resolveTenantAuthorizationRole("admin", "member")).toBe("member");
    expect(resolveTenantAuthorizationRole("admin", "viewer")).toBe("viewer");
  });

  it("preserves explicit elevated membership and ordinary role mappings", () => {
    expect(resolveTenantAuthorizationRole("admin", "tenant_admin")).toBe("admin");
    expect(resolveTenantAuthorizationRole("user", "warehouse_manager")).toBe(
      "warehouse_manager",
    );
  });

  it("fails closed without a canonical current membership role", () => {
    for (const role of [null, undefined, "", " member ", "member/owner", 1]) {
      expect(resolveTenantAuthorizationRole("admin", role), String(role)).toBe(
        role === " member " ? "member" : null,
      );
    }
  });
});

