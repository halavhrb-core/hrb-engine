import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../client/src/pages/Dashboard.tsx", import.meta.url), "utf8");
const commandCenter = readFileSync(new URL("../client/src/pages/CommandCenter.tsx", import.meta.url), "utf8");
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

  it("makes the live integration center discoverable from every control surface", () => {
    expect(dashboard).toContain('{ label: "التكاملات", path: "/integrations"');
    expect(dashboard).toContain('permission: "integrations"');
    expect(commandCenter).toContain('navigate("/integrations")');
    expect(commandCenter).toContain('navigate("/owner/connector-catalog")');
    expect(settings).toContain('title="مركز الربط والتكامل"');
    expect(settings).toContain('navigate("/integrations")');
    expect(settings).toContain('navigate("/owner/connector-catalog")');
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
