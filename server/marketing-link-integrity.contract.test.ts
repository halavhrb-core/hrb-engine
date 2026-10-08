import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const source = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const landing = source("client/src/pages/LandingPage.tsx");
const routes = source("client/src/App.tsx");
const catalog = source("shared/integration-catalog.ts");
const dashboard = source("client/src/pages/integrations/IntegrationsDashboard.tsx");
const setup = source("client/src/components/CustomerConnectionSetup.tsx");

const workspaces = [
  "/accounting",
  "/retail",
  "/sectors/ai",
  "/dashboard",
  "/sectors/manufacturing",
  "/integrations",
  "/inventory",
  "/sectors/agriculture",
  "/logistics/tracking",
  "/monitoring/cameras",
] as const;

const connectors = [
  "salla", "zid", "telegram", "n8n", "tiktok", "hik_connect",
] as const;

/** Static contracts complement running E2E tests; they do not claim live vendor connectivity. */
describe("HRB Figma marketing → actual platform routing", () => {
  it("navigates to registered protected module routes rather than decorative cards", () => {
    expect(landing).toContain('to={item.path}');
    expect(landing).toContain('HRB_MARKETING_WORKSPACES');
    expect(landing).toContain('href="#services"');
    for (const target of workspaces) {
      const routeName = target.slice(1);
      expect(routes, "App.tsx route missing " + target).toContain('path="' + routeName + '"');
      expect(landing, "Landing page missing " + target).toContain('"' + target + '"');
    }
  });

  it("connects public signup and login actions to the real authentication page", () => {
    expect(landing).toContain('to="/login?mode=signup"');
    expect(landing).toContain('to="/login"');
    expect(routes).toContain('publicPath === "/login"');
    expect(routes).toContain("encodeURIComponent(requestedPath)");
    expect(landing).toContain("retailOperationalControls.closure.resolveBootstrap");
    expect(landing).toContain("bootstrap.data.state === \"EXPIRED\"");
  });

  it("routes Salla, Zid, messaging, n8n, social and Hik-Connect to registered connector IDs", () => {
    expect(landing).toContain('to={"/integrations?connector=" + encodeURIComponent(connector.id)}');
    expect(dashboard).toContain('searchParams.get("connector")');
    expect(dashboard).toContain("trpc.integrations.connectionCenter.useQuery");
    expect(dashboard).toContain("operationalReadiness");
    for (const connector of connectors) {
      expect(landing, "Landing connector not linked " + connector).toContain('id: "' + connector + '"');
      const canonicalDefinition = 'id: "' + connector + '"';
      const compactDefinition = '"id":"' + connector + '"';
      expect(
        catalog.includes(canonicalDefinition) || catalog.includes(compactDefinition),
        "Connector missing from registered server catalog: " + connector,
      ).toBe(true);
    }
  });

  it("never claims live connectivity from a saved setup request", () => {
    expect(setup).toContain("trpc.integrations.verifyConnection.useMutation");
    expect(setup).toContain("verify.data?.verified");
    expect(setup).not.toContain("credential.isSuccess || verify.data?.verified");
    expect(dashboard).toContain("!readiness.canClaimLiveService");
    expect(dashboard).toContain('onClick={() => selectConnector(adapter)}');
    expect(dashboard).not.toContain("void begin(adapter.id)");
    expect(dashboard).toContain("متابعة التفويض الخارجي");
  });

  it("does not send the visitor to a third-party provider without an explicit handoff", () => {
    expect(dashboard).toContain("window.location.assign(handoffUrl)");
    expect(dashboard).toContain("noopener noreferrer");
    expect(dashboard).toContain("adapter.workspacePath");
    expect(setup).toContain("entry.workspacePath");
  });
});
