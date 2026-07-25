import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function source(relativePath: string) {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}

describe("enterprise UI production guards", () => {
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
  });

  it("does not fall back malformed tenant references to BURQ", () => {
    const helper = source("server/routers/_helpers.ts");
    expect(helper).not.toContain("isNaN(parsed) ? 1");
    expect(helper).toContain("مرجع المؤسسة في الجلسة غير صالح");
  });

  it("keeps cross-tenant package management behind admin procedures", () => {
    const modulesRouter = source("server/routers/modules.ts");
    expect(modulesRouter).toContain("listTenants: adminProcedure");
    expect(modulesRouter).toContain("tenantConfig: adminProcedure");
    expect(modulesRouter).toContain("setEnabledModules: adminProcedure");
  });
});
