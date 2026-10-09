import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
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
  it("routes integration shortcuts to registered workspaces in their scope", () => {
    for (const catalogOnly of [false, true]) {
      for (const shortcut of integrationShortcuts(catalogOnly)) {
        expectRoute(shortcut.path.slice(1));
        if (catalogOnly) expect(isPlatformOwnerRoute(shortcut.path)).toBe(true);
      }
    }
    const tenantPaths = integrationShortcuts(false).map(
      (shortcut) => shortcut.path,
    );
    // Customer navigation owns internal service routes; integrations own external providers.
    expect(tenantPaths).toEqual([]);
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
    expect(ownerQuick).toContain('access.shell !== "PLATFORM_OWNER"');
    expect(ownerQuick).toContain("access.isPlatformOwner !== true");
    expect(ownerQuick).not.toContain('from "wouter"');
    expect(ownerQuick).toContain('to={item.href}');
    for (const path of ["/admin/source-manager", "/admin/readiness-overview", "/admin/subscription-control"]) {
      expect(ownerQuick).toContain(`href: "${path}"`);
      expectRoute(path.slice(1));
    }
    for (const missingPath of ["/admin/sources", "/admin/capabilities", "/subscription"]) {
      expect(ownerQuick).not.toContain(`href: "${missingPath}"`);
    }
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
    for (const id of ["salla", "zid", "telegram", "whatsapp"]) {
      expect(catalog).toMatch(new RegExp(`(?:\"id\":\"${id}\"|id: \"${id}\")`));
    }
    const setup = read("client/src/components/CustomerConnectionSetup.tsx");
    expect(setup).toContain('["telegram", "salla", "zid", "whatsapp"]');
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
      tga: "/logistics/shipments",
      retail_pos_generic: "/retail/pos",
      retail_erp_generic: "/accounting",
      retail_nvr_onvif: "/monitoring/cameras",
      retail_iot_sensor: "/monitoring/sensors",
      retail_local_print_bridge: "/retail/pos",
      retail_signed_export: "/owner/connect-source",
      retail_custom_readonly: "/owner/connect-source",
    };
    // ZATCA integration stays in the setup catalog, but cannot link to a blank tax screen.
    expect(catalog).toContain('id: "zatca"');
    expect(catalog).not.toContain('workspacePath: "/accounting/tax-zakat"');
    const setup = read("client/src/components/CustomerConnectionSetup.tsx");
    expect(setup).toContain("followup && verify.data?.verified === true");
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
