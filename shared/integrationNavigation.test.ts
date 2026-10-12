import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { INTEGRATION_CATALOG } from "./integration-catalog";
import { integrationShortcuts } from "./integration-shortcuts";

const app = readFileSync(resolve(process.cwd(), "client/src/App.tsx"), "utf8");
const integrationUi = readFileSync(
  resolve(process.cwd(), "client/src/pages/integrations/IntegrationsDashboard.tsx"),
  "utf8",
);
const connectorSetup = readFileSync(
  resolve(process.cwd(), "client/src/components/CustomerConnectionSetup.tsx"),
  "utf8",
);

describe("HRB integration navigation and readiness contracts", () => {
  it("does not duplicate internal tenant workspaces inside external integration setup", () => {
    expect(integrationShortcuts(false)).toEqual([]);
    const financialConnector = INTEGRATION_CATALOG.find(entry => entry.id === "zatca");
    expect(financialConnector?.workspacePath).toBeUndefined();
    expect(financialConnector?.requiresProviderContract).toBe(true);
    for (const connectorId of ["google_maps", "gps", "insurance", "microsoft"]) {
      const connector = INTEGRATION_CATALOG.find(entry => entry.id === connectorId);
      expect(connector?.workspacePath, connectorId).toBeUndefined();
    }
  });

  it("every listed connector workspace resolves to a registered application route", () => {
    const destinations = [...new Set(
      INTEGRATION_CATALOG.flatMap(entry => entry.workspacePath ? [entry.workspacePath] : []),
    )];
    expect(destinations.length).toBeGreaterThan(0);
    for (const path of destinations) {
      expect(app, "missing destination " + path).toContain('path="' + path.slice(1) + '"');
    }
  });

  it("every platform or customer shortcut resolves to a real application route", () => {
    for (const catalogOnly of [true, false]) {
      for (const shortcut of integrationShortcuts(catalogOnly)) {
        expect(app, "missing shortcut " + shortcut.path).toContain(
          'path="' + shortcut.path.slice(1) + '"',
        );
      }
    }
  });

  it("external provider portals use official secure HTTPS handoffs, never fake activation", () => {
    const portals = INTEGRATION_CATALOG.filter(entry => entry.connectionMode === "PROVIDER_PORTAL");
    expect(portals.length).toBeGreaterThan(0);
    for (const entry of portals) {
      expect(entry.startUrl, entry.id).toMatch(/^https:\/\//);
      expect(entry.optionalForTenant).toBe(true);
    }
  });

  it("Salla and Zid require tenant authorization rather than being marked live by presence", () => {
    for (const id of ["salla", "zid"]) {
      const entry = INTEGRATION_CATALOG.find(item => item.id === id);
      expect(entry?.requiresProviderContract).toBe(true);
      expect(entry?.connectionMode).toBe("SERVER_CONFIGURATION");
    }
    expect(integrationUi).toContain("connectionCenter.useQuery");
    expect(integrationUi).toContain("beginConnection.useMutation");
    expect(integrationUi).toContain("operationalReadiness");
    expect(connectorSetup).toContain("verifyConnection.useMutation");
  });
});
