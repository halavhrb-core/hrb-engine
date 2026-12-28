import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CREDENTIAL_IDS, credentialSchema } from "../shared/connection-setup";
import { getIntegrationCatalogEntry } from "../shared/integration-catalog";
import { integrationShortcuts } from "../shared/integration-shortcuts";
import { isPlatformOwnerRoute } from "../shared/platform-owner-routes";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const dashboard = read(
  "client/src/pages/integrations/IntegrationsDashboard.tsx",
);
const app = read("client/src/App.tsx");
const templates = read("client/src/components/CustomerStepTemplates.tsx");
const ownerQuick = read("client/src/components/OwnerQuickAccess.tsx");
const catalog = read("shared/integration-catalog.ts");
const aiProviders = read("client/src/pages/settings/AIProvidersPage.tsx");

function expectRoute(path: string) {
  expect(app).toContain(`path="${path}"`);
}

describe("integration routing contract", () => {
  it("keeps tenant external setup free of internal HRB workspace shortcuts", () => {
    for (const catalogOnly of [false, true]) {
      for (const shortcut of integrationShortcuts(catalogOnly)) {
        expectRoute(shortcut.path.slice(1));
        if (catalogOnly) expect(isPlatformOwnerRoute(shortcut.path)).toBe(true);
      }
    }
    const tenantPaths = integrationShortcuts(false).map(
      (shortcut) => shortcut.path,
    );
    expect(tenantPaths).toEqual([]);
    for (const internalPath of ["/accounting", "/sectors/ai", "/hr/employees", "/advisor"]) {
      expect(tenantPaths).not.toContain(internalPath);
    }
    expect(dashboard).toContain("integrationShortcuts(catalogOnly)");
  });

  it("keeps templates on the real template builder instead of onboarding", () => {
    expect(app).toContain(
      '<Route path="templates" element={<TemplatesPage />} />',
    );
    expect(templates).toContain("إنشاء قوالب خطوات");
    expect(templates).toContain("integrations.saveTemplate.useMutation");
    expect(templates).not.toContain("/setup/template");
  });

  it("routes the owner agents shortcut to the registered AgentConsole", () => {
    expect(ownerQuick).toContain('href: "/admin/agent-console"');
    expect(app).toContain(
      'path="admin/agent-console" element={<AgentConsole />}',
    );
    expect(ownerQuick).not.toContain('href: "/admin/agents"');
  });

  it("gives each social connector an explicit provider handoff instead of a blank setup", () => {
    for (const id of [
      "instagram",
      "facebook",
      "tiktok",
      "linkedin",
      "youtube",
      "x",
    ]) {
      const entry = new RegExp(
        `\\{"id":"${id}"[^\\n]+"connectionMode":"PROVIDER_PORTAL"[^\\n]+"startUrl":"https://`,
      );
      expect(catalog).toMatch(entry);
    }
    expect(dashboard).toContain("`فتح ${adapter.nameAr}`");
    expect(dashboard).toContain("window.location.assign(handoffUrl)");
  });

  it("keeps Salla, Zid, Telegram and WhatsApp on verified server-side credential paths", () => {
    const accessToken = "synthetic-fixture-only";
    for (const input of [
      { integrationId: "salla", accessToken },
      { integrationId: "zid", accessToken, authorizationToken: "synthetic-app-only" },
      { integrationId: "telegram", accessToken: "123456:synthetic_fixture" },
      { integrationId: "whatsapp", accessToken, phoneNumberId: "123456", graphVersion: "v25.0" },
    ]) {
      const id = input.integrationId;
      expect(getIntegrationCatalogEntry(id)?.id).toBe(id);
      expect(CREDENTIAL_IDS).toContain(id);
      expect(credentialSchema.parse(input).integrationId).toBe(id);
      expect(credentialSchema.safeParse({ integrationId: id }).success).toBe(false);
    }
    const setup = read("client/src/components/CustomerConnectionSetup.tsx");
    expect(setup).toMatch(/tokenSupported\s*=\s*CREDENTIAL_IDS\.some\(\s*\(?id\)?\s*=>\s*id\s*===\s*entry\.id\s*\)/);
    expect(setup).toContain("saveCredential.useMutation");
    expect(setup).toContain("verifyConnection.useMutation");
  });

  it("offers current Gemini 3 model ids instead of the obsolete 1.5 picker", () => {
    expect(aiProviders).toContain("gemini-3.8-flash");
    expect(aiProviders).toContain("gemini-3.1-pro-preview");
    expect(aiProviders).not.toContain("gemini-1.5-pro");
  });
  it("maps every internal connector to a non-empty canonical workspace", () => {
    const expected: Record<string, string> = {
      salla: "/retail",
      zid: "/retail",
      n8n: "/automation-center",
      email: "/settings",
      whatsapp: "/advisor",
      zatca: "/accounting/tax-zakat",
      tga: "/logistics/shipments",
      gps: "/logistics/tracking",
      insurance: "/insurance",
      retail_pos_generic: "/retail/pos",
      retail_erp_generic: "/accounting",
      retail_nvr_onvif: "/monitoring/cameras",
      retail_iot_sensor: "/monitoring/sensors",
      retail_local_print_bridge: "/retail/pos",
      retail_signed_export: "/owner/connect-source",
      retail_custom_readonly: "/owner/connect-source",
    };
    for (const [id, path] of Object.entries(expected)) {
      expect(catalog).toContain(path);
      expect(app).toContain(`path="${path.slice(1)}"`);
      const idAt = Math.max(
        catalog.indexOf(`"id":"${id}"`),
        catalog.indexOf(`id: "${id}"`),
      );
      expect(idAt, `catalog entry missing for ${id}`).toBeGreaterThan(-1);
      expect(
        catalog.slice(idAt, idAt + 1200),
        `workspace missing for ${id}`,
      ).toContain(path);
    }
    const setup = read("client/src/components/CustomerConnectionSetup.tsx");
    expect(setup).toContain("entry.workspacePath");
    expect(setup).toContain("workspaceLabelAr");
  });
});
