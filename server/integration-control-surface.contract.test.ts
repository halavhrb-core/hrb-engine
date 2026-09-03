import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../client/src/pages/Dashboard.tsx", import.meta.url), "utf8");
const commandCenter = readFileSync(new URL("../client/src/pages/CommandCenter.tsx", import.meta.url), "utf8");
const loginPage = readFileSync(new URL("../client/src/pages/Login.tsx", import.meta.url), "utf8");
const passwordLoginRoutes = readFileSync(new URL("./_core/passwordLoginRoutes.ts", import.meta.url), "utf8");
const settings = readFileSync(new URL("../client/src/pages/Settings.tsx", import.meta.url), "utf8");
const integrationsPage = readFileSync(new URL("../client/src/pages/integrations/IntegrationsDashboard.tsx", import.meta.url), "utf8");
const integrationsRouter = readFileSync(new URL("./routers/integrations.ts", import.meta.url), "utf8");
const rootRouter = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");
const beginConnectionStart = integrationsRouter.indexOf("  beginConnection:");
const beginConnectionEnd = integrationsRouter.indexOf("\n\n  list:", beginConnectionStart);
const beginConnectionBlock = integrationsRouter.slice(beginConnectionStart, beginConnectionEnd);

describe("integration control surface wiring", () => {
  it("registers one guarded integrations route backed by the canonical router", () => {
    expect(app).toContain('const IntegrationsDashboard = lazy(() => import("./pages/integrations/IntegrationsDashboard"))');
    expect(app).toContain('<Route element={<RouteGuard moduleCode="integrations" />}>');
    expect(app).toContain('<Route path="integrations" element={<IntegrationsDashboard />} />');
    expect(rootRouter).toContain("integrations: integrationsRouter");
  });

  it("keeps the tenant integration center discoverable from tenant surfaces but absent from the platform-owner surface", () => {
    expect(dashboard).toContain('{ label: "التكاملات", path: "/integrations"');
    expect(dashboard).toContain('permission: "integrations"');
    expect(settings).toContain('title="مركز الربط والتكامل"');
    expect(settings).toContain('navigate("/integrations")');
    expect(settings).toContain('navigate("/owner/connector-catalog")');
    expect(commandCenter).not.toContain('navigate("/integrations")');
    expect(commandCenter).not.toContain('navigate("/owner/connector-catalog")');
    expect(commandCenter).toContain("لا تعرض نقطة بيع أو مخزون أو محاسبة أو تشغيل يومي لمؤسسة");
  });

  it("lands only the explicit platform owner on the canonical command surface", () => {
    expect(app).toContain('<Route path="command" element={<RootCommandCenter />} />');
    expect(passwordLoginRoutes.match(/platformOwner \? "\/command"/g)).toHaveLength(2);
    expect(passwordLoginRoutes).not.toContain('platformOwner ? "/admin/platform"');
    expect(loginPage).toContain("typeof data.redirectTo === 'string'");
    expect(loginPage).toContain("data.user?.isPlatformOwner === true");
    expect(loginPage).toContain(
      "onLogin(platformOwner ? 'platform_owner' : role === 'admin' ? 'tenant_admin' : 'user', target)",
    );
    expect(loginPage).not.toContain("data.role === 'admin' ? '/command' : '/'");
    expect(loginPage).not.toContain("onLogin('platform_owner', '/command')");
  });

  it("collects only platform-owner operations in the command surface without bypassing route guards", () => {
    const destinations = [
      "/admin/platform",
      "/admin/modules",
      "/admin/subscription-control",
      "/admin/platform-monitor",
      "/admin/readiness-overview",
      "/admin/source-manager",
      "/admin/activity-log",
    ];

    expect(commandCenter).toContain("const ownerDestinations");
    expect(commandCenter).toContain("نطاق مالك المنصة فقط");
    expect(commandCenter).toContain("onClick={() => navigate(item.path)}");
    expect(commandCenter).toContain("ولا يحوّل جلسة المالك إلى جلسة مستأجر");
    expect(commandCenter).not.toContain('path: "/retail/operations"');
    expect(commandCenter).not.toContain('path: "/owner/connector-catalog"');
    for (const destination of destinations) {
      expect(commandCenter).toContain(`path: "${destination}"`);
    }
  });

  it("uses live tenant-scoped procedures and never promotes a hand-off to ACTIVE in the browser", () => {
    expect(integrationsPage).toContain("trpc.integrations.connectionCenter.useQuery");
    expect(integrationsPage).toContain("trpc.integrations.beginConnection.useMutation");
    expect(integrationsPage).toContain("trpc.msOAuth.getLoginUrl.useQuery");
    expect(integrationsRouter).toContain("WHERE tenant_id = ${tenantId}");
    expect(beginConnectionStart).toBeGreaterThanOrEqual(0);
    expect(beginConnectionEnd).toBeGreaterThan(beginConnectionStart);
    expect(beginConnectionBlock).toContain('"AWAITING_AUTHORIZATION" as const');
    expect(beginConnectionBlock).not.toContain("'ACTIVE'");
  });
});
