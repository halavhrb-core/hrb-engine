import { describe, expect, it } from "vitest";
import type { User } from "../drizzle/schema";
import {
  RBAC_MODULES,
  getModuleForRoute,
  hasPermission,
  normalizePermissions,
} from "./auth/rbac";
import { resolveTenantId } from "./routers/_helpers";

function userWithTenant(tenantId: string | null): User {
  return { tenantId } as User;
}

describe("security boundaries", () => {
  it("expands the legacy wildcard to the current explicit allow-list", () => {
    const permissions = normalizePermissions(["*"]);
    expect(permissions).toEqual([...RBAC_MODULES]);
    expect(permissions).not.toContain("*");
  });

  it("drops unknown and malformed permissions", () => {
    expect(normalizePermissions(["dashboard", "future-unreviewed-module", 123])).toEqual(["dashboard"]);
    expect(hasPermission(["dashboard"], "future-unreviewed-module")).toBe(false);
    expect(getModuleForRoute("/unregistered-module/page")).toBe("unknown");
  });

  it("fails closed for missing, malformed, or injected tenant identity", () => {
    expect(resolveTenantId(userWithTenant("default"))).toBe(1);
    expect(resolveTenantId(userWithTenant("42"))).toBe(42);
    expect(() => resolveTenantId(userWithTenant(null))).toThrow();
    expect(() => resolveTenantId(userWithTenant("BURQ"))).toThrow();
    expect(() => resolveTenantId(userWithTenant("1 OR 1=1"))).toThrow();
    expect(() => resolveTenantId(userWithTenant("1abc"))).toThrow();
    expect(() => resolveTenantId(userWithTenant("0"))).toThrow();
  });

  it("guards tracking points through the owning tenant trip", async () => {
    const fs = await import("node:fs");
    const source = fs.readFileSync("server/routers/trips.ts", "utf8");
    expect(source).toContain("assertTripBelongsToTenant");
    expect(source).toContain("eq(trips.tenantId, tenantId)");
    expect(source).toContain("mutation(async ({ ctx, input })");
    expect(source).toContain("query(async ({ ctx, input })");
  });

  it("keeps every business router behind authentication and tenant resolution", async () => {
    const fs = await import("node:fs");
    const routerFiles = [
      "server/routers/vehicles.ts",
      "server/routers/drivers.ts",
      "server/routers/customers.ts",
      "server/routers/shipments.ts",
      "server/routers/trips.ts",
      "server/routers/locations.ts",
      "server/routers/dashboard.ts",
    ];

    for (const file of routerFiles) {
      const source = fs.readFileSync(file, "utf8");
      expect(source).toContain("protectedProcedure");
      expect(source).toContain("resolveTenantId");
      expect(source).not.toContain("publicProcedure");
    }
  });
});
