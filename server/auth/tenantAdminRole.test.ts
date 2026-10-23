import { describe, expect, it } from "vitest";
import { isTenantAdminRole } from "./tenantAdminRole.ts";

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
