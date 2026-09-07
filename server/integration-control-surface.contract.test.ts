import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const tenantOwner = readFileSync(new URL("../client/src/pages/admin/AdminDashboard.tsx", import.meta.url), "utf8");
const commandCenter = readFileSync(new URL("../client/src/pages/CommandCenter.tsx", import.meta.url), "utf8");
const loginPage = readFileSync(new URL("../client/src/pages/Login.tsx", import.meta.url), "utf8");
const passwordLoginRoutes = readFileSync(new URL("./_core/passwordLoginRoutes.ts", import.meta.url), "utf8");
const platformOwnerAuth = readFileSync(new URL("./auth/platformOwner.ts", import.meta.url), "utf8");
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

  it("keeps the tenant integration center discoverable only when module and permission allow it", () => {
    expect(tenantOwner).toContain('path: "/integrations"');
    expect(tenantOwner).toContain('requiredModule: "integrations"');
    expect(tenantOwner).toContain('requiredPermission: "integrations"');
    expect(settings).toContain('title="مركز الربط والتكامل"');
    expect(settings).toContain('navigate("/integrations")');
    expect(settings).toContain('navigate("/owner/connector-catalog")');
    expect(commandCenter).not.toContain('to="/integrations"');
    expect(commandCenter).not.toContain('to="/owner/connector-catalog"');
  });

  it("keeps post-login landing server-authoritative and centralized", () => {
    expect(app).toContain('<Route path="command" element={<RootCommandCenter />} />');
    expect(passwordLoginRoutes).toContain("postLoginPathForIdentity");
    expect(passwordLoginRoutes).toContain("redirectTo: activationReturn ?? postLoginPathForIdentity(identity)");
    expect(platformOwnerAuth).toContain("export function postLoginPathForIdentity");
    expect(platformOwnerAuth).toContain('if (isPlatformOwnerIdentity(identity, configuredIds)) return "/admin/platform"');
    expect(platformOwnerAuth).toContain('return identity.role === "admin" ? "/admin" : "/dashboard"');
    expect(loginPage).toContain("typeof data.redirectTo === 'string'");
    expect(loginPage).toContain("data.user?.isPlatformOwner === true");
    expect(loginPage).not.toContain("data.role === 'admin' ? '/command' : '/'");
    expect(loginPage).not.toContain("onLogin('platform_owner', '/command')");
  });

  it("collects only platform-owner decisions in the command surface without bypassing route guards", () => {
    for (const destination of [
      "/admin/tenants",
      "/admin/subscription-control",
      "/admin/platform-monitor",
      "/admin/readiness-overview",
    ]) {
      expect(commandCenter).toContain(`to=\"${destination}\"`);
    }
    expect(commandCenter).toContain("مالك منصة HRB");
    expect(commandCenter).toContain("التنفيذ والأدلة التقنية تبقى خلف الكواليس");
    expect(commandCenter).toContain("blocked.slice(0, 5)");
    expect(commandCenter).not.toContain('to="/retail/operations"');
    expect(commandCenter).not.toContain('to="/owner/connector-catalog"');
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
