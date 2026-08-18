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

describe("permission normalisation", () => {
  it("expands the legacy wildcard to the current explicit allow-list", () => {
    const permissions = normalizePermissions(["*"]);
    expect(permissions).toEqual([...RBAC_MODULES]);
    expect(permissions).not.toContain("*");
  });

  it("does not extend wildcard authority into the future", () => {
    const granted = normalizePermissions(["*"]);
    expect(granted).not.toContain("future-unreviewed-module");
    expect(hasPermission(granted, "future-unreviewed-module")).toBe(false);
  });

  it("drops unknown and malformed permissions", () => {
    expect(normalizePermissions(["dashboard", "future-unreviewed-module", 123])).toEqual(["dashboard"]);
    expect(hasPermission(["dashboard"], "future-unreviewed-module")).toBe(false);
    expect(getModuleForRoute("/unregistered-module/page")).toBe("unknown");
  });

  it("refuses a non-array permissions value outright", () => {
    for (const malformed of [null, undefined, "*", { all: true }, 1]) {
      expect(normalizePermissions(malformed)).toEqual([]);
    }
  });
});

describe("tenant identity", () => {
  it("fails closed for missing, malformed, or injected tenant identity", () => {
    expect(resolveTenantId(userWithTenant("burq-ghaith"))).toBe("burq-ghaith");
    for (const invalid of [null, "", "default", "1", "0", "1 OR 1=1", "1abc'"]) {
      expect(() => resolveTenantId(userWithTenant(invalid))).toThrow();
    }
  });

  it("validates shape and leaves existence to requireTenant", () => {
    expect(resolveTenantId(userWithTenant("BURQ "))).toBe("BURQ");
  });
});

describe("business router protection", () => {
  const admittedRealDataRouters = [
    "server/routers/vehicles.ts",
    "server/routers/drivers.ts",
    "server/routers/customers.ts",
    "server/routers/shipments.ts",
    "server/routers/trips.ts",
  ];
  const routerFiles = [...admittedRealDataRouters, "server/routers/dashboard.ts"];

  it("exposes no business procedure without authentication", async () => {
    const fs = await import("node:fs");
    for (const file of routerFiles) {
      const source = fs.readFileSync(file, "utf8");
      expect(source, file).not.toContain("publicProcedure");
    }
  });

  it("resolves the tenant in every business router", async () => {
    const fs = await import("node:fs");
    for (const file of routerFiles) {
      const source = fs.readFileSync(file, "utf8");
      expect(source, file).toContain("resolveTenantId");
    }
  });

  it("requires legal admission plus module entitlement for real-data routers", async () => {
    const fs = await import("node:fs");
    for (const file of admittedRealDataRouters) {
      const source = fs.readFileSync(file, "utf8");
      const admitted =
        source.includes("admittedEnterpriseProcedure") ||
        source.includes("admittedEnterpriseAdminProcedure");
      expect(admitted, `${file} must use an admitted enterprise procedure`).toBe(true);
    }

    const dashboard = fs.readFileSync("server/routers/dashboard.ts", "utf8");
    expect(dashboard).toContain("enterpriseProcedure");
  });

  it("proves trip ownership before serving tracking points", async () => {
    const fs = await import("node:fs");
    const source = fs.readFileSync("server/routers/trips.ts", "utf8");
    expect(source).toContain("assertTripInTenant");
    expect(source).toContain("eq(trips.tenantId, tenantId)");
    expect(source).toContain("eq(tripTracking.tenantId, tenantId)");
  });
});
