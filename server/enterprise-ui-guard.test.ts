import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function source(relativePath: string) {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}

describe("enterprise production guards", () => {
  it("does not reintroduce a fixed million-riyal insurance claim", () => {
    const layout = source("client/src/components/Layout.tsx");
    const dashboard = source("client/src/pages/Dashboard.tsx");
    const shipments = source("client/src/pages/logistics/Shipments.tsx");
    expect(layout).not.toContain("1,000,000");
    expect(dashboard).not.toContain("1,000,000");
    expect(shipments).not.toContain("1,000,000");
  });

  it("does not restore the legacy hardcoded reports", () => {
    const reports = source("client/src/pages/Reports.tsx");
    expect(reports).not.toContain(">156<");
    expect(reports).not.toContain(">89<");
    expect(reports).not.toContain("245K");
    expect(reports).not.toContain("94.2%");
    expect(reports).not.toContain("+12% عن الشهر الماضي");
  });

  it("uses the central navigation registry rather than a local static sidebar", () => {
    const layout = source("client/src/components/Layout.tsx");
    expect(layout).toContain("buildEnterpriseNavigation");
    expect(layout).not.toContain("const navGroups:");
  });

  it("keeps sector routes independent with legacy redirects", () => {
    const app = source("client/src/App.tsx");
    expect(app).toContain('path="sectors/manufacturing"');
    expect(app).toContain('path="sectors/agriculture"');
    expect(app).toContain('path="locations/factories" element={<Navigate to="/sectors/manufacturing"');
    expect(app).toContain('path="locations/farms" element={<Navigate to="/sectors/agriculture"');
  });

  it("does not silently assign customer 1 when creating a shipment", () => {
    const shipments = source("client/src/pages/logistics/Shipments.tsx");
    expect(shipments).not.toMatch(/customerId[^\n]+\|\|\s*1/);
    expect(shipments).toContain("اختر عميلاً مسجلاً");
    expect(shipments).toContain("customers.shipmentOptions");
  });

  it("does not generate fake insurance references or auto-activate new shipments", () => {
    const shipmentRouter = source("server/routers/shipments.ts");
    expect(shipmentRouter).not.toContain("INS-BURQ");
    expect(shipmentRouter).toContain("insuranceActive: false");
    expect(shipmentRouter).toContain("insurancePolicyRef: null");
    expect(shipmentRouter).toContain("eq(customers.tenantId, tenantId)");
  });

  it("verifies the parent tenant before reading or writing GPS points", () => {
    const tripRouter = source("server/routers/trips.ts");
    const addTracking = tripRouter.indexOf("addTrackingPoint:");
    const getTracking = tripRouter.indexOf("getTracking:");
    expect(addTracking).toBeGreaterThan(-1);
    expect(getTracking).toBeGreaterThan(addTracking);
    expect(tripRouter.slice(addTracking, getTracking)).toContain("assertTripInTenant");
    expect(tripRouter.slice(getTracking)).toContain("assertTripInTenant");
  });

  it("does not fall back malformed tenant references to a default tenant", async () => {
    const helper = source("server/routers/_helpers.ts");
    expect(helper).not.toContain("isNaN(parsed) ? 1");
    const { resolveTenantId } = await import("./routers/_helpers");
    const withTenant = (tenantId: unknown) => ({ id: 1, role: "admin", tenantId }) as never;
    expect(resolveTenantId(withTenant("burq-ghaith"))).toBe("burq-ghaith");
    expect(() => resolveTenantId(null)).toThrow();
    expect(() => resolveTenantId(withTenant(null))).toThrow();
    expect(() => resolveTenantId(withTenant(""))).toThrow();
    expect(() => resolveTenantId(withTenant("   "))).toThrow();
    expect(() => resolveTenantId(withTenant("burq ghaith"))).toThrow();
    expect(() => resolveTenantId(withTenant("1 OR 1=1"))).toThrow();
  });

  it("enforces module activation and RBAC inside tRPC procedures", () => {
    const trpc = source("server/_core/trpc.ts");
    const access = source("server/auth/enterpriseAccess.ts");
    expect(trpc).toContain("enterpriseProcedure");
    expect(trpc).toContain("admittedEnterpriseProcedure");
    expect(trpc).toContain("assertEnterpriseAccess");
    expect(access).toContain("tenant.isActive");
    expect(access).toContain("!tenant || !tenant.isActive");
    expect(access).toContain("isModuleEnabled");
    expect(access).toContain("getUserPermissions");
  });

  it("keeps ordinary dashboard access behind enterprise RBAC", () => {
    expect(source("server/routers/dashboard.ts")).toContain("enterpriseProcedure");
  });

  it("keeps real operational data behind legal admission plus enterprise RBAC", () => {
    const realDataRouters = [
      "server/routers/customers.ts",
      "server/routers/vehicles.ts",
      "server/routers/drivers.ts",
      "server/routers/shipments.ts",
      "server/routers/trips.ts",
    ];
    for (const file of realDataRouters) {
      const body = source(file);
      const admitted =
        body.includes("admittedEnterpriseProcedure") ||
        body.includes("admittedEnterpriseAdminProcedure");
      expect(admitted, file).toBe(true);
    }
  });

  it("separates platform-owner operations from tenant administration", () => {
    const trpc = source("server/_core/trpc.ts");
    const modulesRouter = source("server/routers/modules.ts");
    const platformOwner = source("server/auth/platformOwner.ts");
    expect(trpc).toContain("platformOwnerProcedure");
    expect(platformOwner).toContain("parsePlatformOwnerUserIds(configuredIds)");
    expect(platformOwner).toContain('identity.role === "admin"');
    expect(trpc).toContain("isPlatformOwnerIdentity(");
    expect(trpc).not.toContain('ctx.user.tenantId?.trim() === "default"');
    expect(modulesRouter).toContain("listTenants: platformOwnerProcedure");
    expect(modulesRouter).toContain("tenantConfig: platformOwnerProcedure");
    expect(modulesRouter).toContain("setEnabledModules: platformOwnerProcedure");
    expect(modulesRouter).not.toContain("listTenants: adminProcedure");
  });
});
