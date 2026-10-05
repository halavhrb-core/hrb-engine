import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const dashboard = read("client/src/pages/integrations/IntegrationsDashboard.tsx");
const app = read("client/src/App.tsx");
const templates = read("client/src/components/CustomerStepTemplates.tsx");
const ownerQuick = read("client/src/components/OwnerQuickAccess.tsx");
const catalog = read("shared/integration-catalog.ts");
const aiProviders = read("client/src/pages/settings/AIProvidersPage.tsx");

function expectRoute(path: string) {
  expect(app).toContain(`path="${path}"`);
}

describe("integration routing contract", () => {
  it("routes every top integration capability to its real workspace", () => {
    expect(dashboard).toContain('to="/accounting"');
    expect(dashboard).toContain('to="/sectors/ai"');
    expect(dashboard).toContain('to="/hr/employees"');
    expect(dashboard).toContain('to="/templates"');
    expect(dashboard).toContain('catalogOnly?"/admin/agent-console":"/advisor"');
    for (const route of ["accounting", "sectors/ai", "hr/employees", "templates", "advisor", "admin/agent-console"]) expectRoute(route);
  });

  it("keeps templates on the real template builder instead of onboarding", () => {
    expect(app).toContain('<Route path="templates" element={<TemplatesPage />} />');
    expect(templates).toContain("إنشاء قوالب خطوات");
    expect(templates).toContain("integrations.saveTemplate.useMutation");
    expect(templates).not.toContain('/setup/template');
  });

  it("routes the owner agents shortcut to the registered AgentConsole", () => {
    expect(ownerQuick).toContain('href: "/admin/agent-console"');
    expect(app).toContain('path="admin/agent-console" element={<AgentConsole />}');
    expect(ownerQuick).not.toContain('href: "/admin/agents"');
  });

  it("gives each social connector an explicit provider handoff instead of a blank setup", () => {
    for (const id of ["instagram", "facebook", "tiktok", "linkedin", "youtube", "x"]) {
      const entry = new RegExp(`\\{"id":"${id}"[^\\n]+"connectionMode":"PROVIDER_PORTAL"[^\\n]+"startUrl":"https://`);
      expect(catalog).toMatch(entry);
    }
    expect(dashboard).toContain('`فتح ${adapter.nameAr}`');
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
});
