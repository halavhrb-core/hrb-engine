import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { MODULE_CODES } from "@shared/enterprise-modules";
import { isPlatformOwnerRoute } from "@shared/platform-owner-routes";
import { buildEnterpriseNavigation } from "./enterpriseNavigation";

const root = process.cwd();
const appSource = readFileSync(resolve(root, "client/src/App.tsx"), "utf8");
const layoutSource = readFileSync(resolve(root, "client/src/components/Layout.tsx"), "utf8");
const ownerPageSource = readFileSync(resolve(root, "client/src/pages/admin/PlatformOwner.tsx"), "utf8");
const commandPageSource = readFileSync(resolve(root, "client/src/pages/CommandCenter.tsx"), "utf8");
const platformOwnerSource = readFileSync(resolve(root, "server/auth/platformOwner.ts"), "utf8");

const ownerOnlyPaths = [
  "/admin/platform",
  "/admin/agent-console",
  "/admin/smart-capture-readiness",
  "/admin/modules",
  "/admin/subscription-control",
  "/admin/command-center",
  "/command",
  "/admin/platform-monitor",
  "/admin/readiness-overview",
  "/admin/source-manager",
  "/admin/activity-log",
] as const;

function paths(isPlatformOwner: boolean) {
  return buildEnterpriseNavigation({
    enabledModules: MODULE_CODES,
    permissions: ["*"],
    role: "admin",
    isPlatformOwner,
  })
    .flatMap(group => group.items)
    .map(item => item.path);
}

describe("platform owner isolation", () => {
  it("never exposes platform-owner destinations to a tenant administrator", () => {
    const tenantAdmin = paths(false);
    for (const path of ownerOnlyPaths) {
      expect(tenantAdmin, `tenant admin unexpectedly received ${path}`).not.toContain(path);
    }

    expect(tenantAdmin).toContain("/admin/users");
    expect(tenantAdmin).toContain("/admin/roles");
    expect(tenantAdmin).toContain("/admin/audit-log");
  });

  it("marks every published owner destination as server-authoritative owner-only", () => {
    for (const path of ownerOnlyPaths) {
      expect(isPlatformOwnerRoute(path), `${path} missing from server owner registry`).toBe(true);
      expect(isPlatformOwnerRoute(`${path}/nested`), `${path} prefix not protected`).toBe(true);
    }

    expect(isPlatformOwnerRoute("/admin/users")).toBe(false);
    expect(isPlatformOwnerRoute("/admin/roles")).toBe(false);
    expect(isPlatformOwnerRoute("/admin/audit-log")).toBe(false);
    expect(isPlatformOwnerRoute("/retail/pos")).toBe(false);
  });

  it("keeps the platform-owner shell free of tenant operational destinations", () => {
    const owner = paths(true);
    for (const path of [
      "/",
      "/workspace",
      "/retail",
      "/retail/pos",
      "/inventory",
      "/accounting",
      "/crm",
      "/admin/users",
      "/admin/roles",
      "/admin/audit-log",
    ]) {
      expect(owner, `platform owner unexpectedly received tenant route ${path}`).not.toContain(path);
    }

    expect(owner).toContain("/admin/platform");
    expect(owner).toContain("/command");
  });

  it("exposes owner configuration and Elias without adding tenant AI services", () => {
    const owner = paths(true);
    for (const path of ["/settings/ai-providers", "/settings/microsoft-oauth"]) {
      expect(owner).toContain(path);
      expect(paths(false)).not.toContain(path);
      expect(isPlatformOwnerRoute(path)).toBe(true);
    }
    expect(owner).toContain("/admin/agent-console");
    expect(owner).not.toContain("/sectors/ai");
  });

  it("puts the protected Elias route first on the owner home and in mobile shortcuts", () => {
    const guard = ownerPageSource.indexOf("if (sessionQuery.isError || !ownerScope)");
    const entry = ownerPageSource.indexOf('to="/admin/agent-console"');
    expect(guard).toBeGreaterThan(-1);
    expect(entry).toBeGreaterThan(guard);
    expect(entry).toBeLessThan(ownerPageSource.indexOf('to="/admin/platform/content"'));
    expect(ownerPageSource).toContain("تحدّث مع إلياس");
    expect(ownerPageSource).not.toContain("/api/owner/chat");
    expect(layoutSource).toMatch(/preferredIds = isPlatformOwner\s*\? \["platform-owner", "owner-elias"/);
    const groups = appSource.split('<Route element={<RouteGuard moduleCode="admin" platformOwnerOnly />}>').slice(1);
    expect(groups.some(group => group.split("</Route>")[0].includes('path="admin/agent-console"'))).toBe(true);
  });

  it("wraps both owner entry surfaces in a platform-owner-only route guard", () => {
    expect(appSource).toContain('<Route element={<RouteGuard moduleCode="admin" platformOwnerOnly />}>');
    expect(appSource).toContain('<Route path="admin/platform" element={<PlatformOwner />} />');
    expect(appSource).toContain('<Route path="command" element={<RootCommandCenter />} />');
  });

  it("requires an explicit server-controlled owner allow-list and admin role", () => {
    expect(platformOwnerSource).toContain('const PLATFORM_OWNER_USER_IDS_ENV = "PLATFORM_OWNER_USER_IDS"');
    expect(platformOwnerSource).toContain('identity.role === "admin"');
    expect(platformOwnerSource).toContain("parsePlatformOwnerUserIds(configuredIds).has(identity.id)");
  });

  it("proves the owner shell before loading any cross-tenant owner data", () => {
    expect(ownerPageSource).toContain("const sessionQuery = trpc.modules.current.useQuery");
    expect(ownerPageSource).toContain('sessionQuery.data?.access.isPlatformOwner === true');
    expect(ownerPageSource).toContain('sessionQuery.data?.access.shell === "PLATFORM_OWNER"');
    expect(ownerPageSource).not.toContain("modules.listTenants.useQuery");
    expect(ownerPageSource).not.toContain("platformMonitor.status.useQuery");
    expect(ownerPageSource).not.toContain("tenantConfig.useQuery");
    expect(ownerPageSource).toContain("لم يتم طلب أو عرض بيانات متعددة المؤسسات");
    expect(ownerPageSource).toContain("لا تُحمّل هذه الواجهة بيانات المؤسسات أو المراقبة مسبقًا");
    expect(ownerPageSource).toContain("sessionQuery.isError || !ownerScope");
  });

  it("fails closed while Safari/mobile session scope is unresolved", () => {
    expect(layoutSource).not.toContain("readMirroredPermissions");
    expect(layoutSource).not.toMatch(/sessionStorage\s*\./);
    expect(layoutSource).not.toContain("CORE_MODULES");
    expect(layoutSource).toContain("const enabledModules: readonly ModuleCode[] = modulesQuery.data?.enabledModules ?? []");
    expect(layoutSource).toContain('serverAccess?.shell === "PLATFORM_OWNER"');
    expect(layoutSource).toContain("if (modulesQuery.isLoading)");
    expect(layoutSource).toContain("جارٍ التحقق من نطاق الجلسة");
    expect(layoutSource).toContain("لن تظهر مساحة المالك أو مساحة المؤسسة حتى يثبت الخادم نوع الجلسة وصلاحياتها.");
    expect(layoutSource).toContain("if (modulesQuery.isError || !modulesQuery.data)");
    expect(layoutSource).toContain("لم تُفتح قائمة المالك أو المؤسسة احترازيًا");
  });

  it("uses the same authoritative navigation for desktop, bottom tabs and the mobile drawer", () => {
    expect(layoutSource.match(/groups=\{navGroups\}/g)?.length).toBe(2);
    expect(layoutSource).toContain("const bottomTabs = useMemo");
    expect(layoutSource).toContain("navGroups.find(candidate => candidate.items.some");
    expect(layoutSource).toContain('["/", "/dashboard", "/admin"].includes(location.pathname)');
    expect(layoutSource).toContain("<Navigate to=\"/admin/platform\" replace />");
    expect(layoutSource).not.toContain("HRB ENGINE");
    expect(layoutSource).toContain("مَدار الأعمال");
    expect(layoutSource).toContain("findNavigationTitle(navGroups, location.pathname)");
  });

  it("keeps owner screens functional and hides internal assistant/provider naming", () => {
    for (const source of [ownerPageSource, commandPageSource]) {
      expect(source).not.toContain("AgentConsole");
      expect(source).not.toContain("وكيل");
      expect(source).not.toContain("مزوّدو الذكاء الاصطناعي");
      expect(source).not.toContain("Relevance");
      expect(source).not.toContain("Aperture");
      expect(source).not.toContain("n8n");
      expect(source).not.toContain("Codex");
      expect(source).not.toContain("Manus");
    }
  });
});
