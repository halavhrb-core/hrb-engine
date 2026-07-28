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

  it("does not fall back malformed tenant references to BURQ", () => {
    const helper = source("server/routers/_helpers.ts");
    expect(helper).not.toContain("isNaN(parsed) ? 1");
    expect(helper).toContain("مرجع المؤسسة في الجلسة غير صالح");
  });

  it("enforces module activation and RBAC inside tRPC procedures", () => {
    const trpc = source("server/_core/trpc.ts");
    const access = source("server/auth/enterpriseAccess.ts");
    expect(trpc).toContain("enterpriseProcedure");
    expect(trpc).toContain("assertEnterpriseAccess");
    expect(access).toContain("tenant.status !== \"active\"");
    expect(access).toContain("isModuleEnabled");
    expect(access).toContain("getUserPermissions");
  });

  it("keeps operational routers behind server-side enterprise procedures", () => {
    const routerFiles = [
      "server/routers/dashboard.ts",
      "server/routers/customers.ts",
      "server/routers/vehicles.ts",
      "server/routers/drivers.ts",
      "server/routers/shipments.ts",
      "server/routers/trips.ts",
      "server/routers/locations.ts",
    ];

    routerFiles.forEach(file => {
      expect(source(file), file).toContain("enterpriseProcedure");
    });
  });

  it("separates platform-owner operations from tenant administration", () => {
    const trpc = source("server/_core/trpc.ts");
    const modulesRouter = source("server/routers/modules.ts");

    expect(trpc).toContain("platformOwnerProcedure");
    expect(trpc).toContain("isPlatformOwnerIdentity(ctx.user)");
    expect(trpc).not.toContain('ctx.user.tenantId?.trim() !== "default"');
    expect(modulesRouter).toContain("listTenants: platformOwnerProcedure");
    expect(modulesRouter).toContain("tenantConfig: platformOwnerProcedure");
    expect(modulesRouter).toContain("setEnabledModules: platformOwnerProcedure");
    expect(modulesRouter).not.toContain("listTenants: adminProcedure");
  });
});
