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

  // Behaviour, not wording. This test used to grep _helpers.ts for an Arabic
  // rejection message, which broke as soon as the duplicate numeric resolver was
  // deleted and the helper began delegating to server/_core/tenant.ts. Grepping a
  // localised string also means any rewording of a user-facing message registers
  // as a security regression, and a message can be present in a file that never
  // reaches the throw. So the resolver is exercised directly instead.
  it("does not fall back malformed tenant references to a default tenant", async () => {
    const helper = source("server/routers/_helpers.ts");
    expect(helper).not.toContain("isNaN(parsed) ? 1");

    const { resolveTenantId } = await import("./routers/_helpers");
    const withTenant = (tenantId: unknown) =>
      ({ id: 1, role: "admin", tenantId }) as never;

    // A real key resolves.
    expect(resolveTenantId(withTenant("burq-ghaith"))).toBe("burq-ghaith");

    // Absent, blank and malformed references throw rather than silently becoming
    // some other tenant. A fallback here would serve one organisation's data to a
    // session that named none.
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
    expect(trpc).toContain("assertEnterpriseAccess");
    // The deployed tenants table carries `is_active` (boolean), not `status`
    // (text). The earlier query read columns that do not exist, so it could never
    // succeed against the real database — which left the grant-everything branch
    // as the only reachable path through the function. The code was corrected to
    // the deployed schema; this assertion had stayed on the unapplied MySQL
    // generation's column names.
    expect(access).toContain("tenant.isActive");
    expect(access).toContain("!tenant || !tenant.isActive");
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
      // server/routers/locations.ts is deliberately NOT listed.
      //
      // The file is absent from this branch and present on three others, but every
      // available copy is written against the unapplied MySQL generation: it reads
      // `result[0].insertId`, which PostgreSQL does not return (it needs RETURNING
      // id), so `create` would fail on first use. It also carries `if (!db) return
      // []` (an infrastructure outage rendered as an empty business result),
      // `protectedProcedure` rather than `enterpriseProcedure`, and the numeric
      // resolveTenantId contract that the varchar(64) schema retired.
      //
      // No `locations` table is deployed either — the deployed equivalent is
      // `warehouses`. Recovering the file would therefore mean building a table,
      // rewriting the router, and adding a migration: construction, not recovery.
      // Nothing in the client calls it; only this test asked for it.
      //
      // Recorded as MISSING-DEFERRED. The right time to build it is when the
      // grocery sector starts, since its `store`, `warehouse` and `checkpoint`
      // types become operationally necessary then — and it can be written against
      // PostgreSQL and enterpriseProcedure from the first line.
    ];

    routerFiles.forEach(file => {
      expect(source(file), file).toMatch(/(?:admittedEnterpriseProcedure|enterpriseProcedure)/);
    });
  });

  it("does not let a direct URL bypass the selected business activity", () => {
    const guard = source("client/src/components/RouteGuard.tsx");
    expect(guard).toContain("businessActivityPresentationModules");
    expect(guard).toContain("isBusinessActivityId");
    expect(guard).toContain("هذه الخدمة ليست ضمن نشاط مؤسستك");

    const activityCheck = guard.indexOf("businessActivityPresentationModules(activityTemplate)");
    const activationCheck = guard.indexOf("!modulesQuery.data?.enabledModules.includes(effectiveModuleCode)");
    expect(activityCheck).toBeGreaterThan(-1);
    expect(activationCheck).toBeGreaterThan(activityCheck);
  });

  it("offers a self-service package activation without accepting another tenant id", () => {
    const guard = source("client/src/components/RouteGuard.tsx");
    const modulesRouter = source("server/routers/modules.ts");
    const start = modulesRouter.indexOf("activateCurrentTenantModule:");
    const end = modulesRouter.indexOf("tenantConfig: platformOwnerProcedure");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const procedure = modulesRouter.slice(start, end);
    expect(procedure).toContain("protectedProcedure");
    expect(procedure).toContain("findTenantForUser(db, ctx.user.tenantId)");
    expect(procedure).not.toContain("tenantId: z.string");
    expect(guard).toContain("activateCurrentTenantModule.useMutation");
    expect(guard).toContain("تفعيل الحزمة الآن");
  });

  it("separates platform-owner operations from tenant administration", () => {
    const trpc = source("server/_core/trpc.ts");
    const modulesRouter = source("server/routers/modules.ts");
    const platformOwner = source("server/auth/platformOwner.ts");

    expect(trpc).toContain("platformOwnerProcedure");

    // Platform ownership is an explicit server-controlled allow-list
    // (PLATFORM_OWNER_USER_IDS) plus the immutable admin role. There is no
    // tenant-name fallback because tenant membership is session-scoped and must
    // never become a global ownership grant.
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
