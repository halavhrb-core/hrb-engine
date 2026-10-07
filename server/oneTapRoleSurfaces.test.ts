import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const login = readFileSync(resolve(root, "client/src/pages/LoginPage.tsx"), "utf8");
const tenantOwner = readFileSync(resolve(root, "client/src/pages/admin/AdminDashboard.tsx"), "utf8");
const platformOwner = readFileSync(resolve(root, "client/src/pages/admin/PlatformOwner.tsx"), "utf8");
const subscriptionControl = readFileSync(resolve(root, "client/src/pages/admin/SubscriptionControlCenter.tsx"), "utf8");
const platformMonitor = readFileSync(resolve(root, "client/src/pages/PlatformMonitorPage.tsx"), "utf8");
const commandCenter = readFileSync(resolve(root, "client/src/pages/CommandCenter.tsx"), "utf8");
const legacyCommandCenter = readFileSync(resolve(root, "client/src/pages/admin/CommandCenter.tsx"), "utf8");
const layout = readFileSync(resolve(root, "client/src/components/Layout.tsx"), "utf8");
const navigation = readFileSync(resolve(root, "client/src/navigation/enterpriseNavigation.ts"), "utf8");
const landing = readFileSync(resolve(root, "client/src/pages/LandingPage.tsx"), "utf8");
const dashboard = readFileSync(resolve(root, "client/src/pages/Dashboard.tsx"), "utf8");

describe("one-tap role surfaces", () => {
  it("keeps business classification out of login while marketing supported activities publicly", () => {
    for (const hidden of ["سوبرماركت", "بقالة", "مصنع", "لوجستيات", "مطعم", "ورشة", "مزرعة", "قطع غيار", "تجزئة"]) {
      expect(login).not.toContain(hidden);
    }
    for (const required of [
      "المصانع والتصنيع",
      "المؤسسات والتجزئة",
      "المزارع",
      "الأتمتة والتكامل",
      "تعرف على HRB",
      "الثقة والأمان",
      "كيف تعمل المنصة؟",
    ]) {
      expect(landing).toContain(required);
    }
    for (const anchor of ["#about", "#why-hrb", "#services", "#trust", "#start"]) {
      expect(landing).toContain(anchor);
    }
    for (const operationalPrompt of ["ماذا تريد أن تنجز؟", "اختر نشاط مؤسستك", "تشغيل النشاط"]) {
      expect(landing).not.toContain(operationalPrompt);
    }
  });

  it("sends public start actions to signup while keeping login separate", () => {
    expect(landing).toContain('navigate("/login?mode=signup")');
    expect(landing).toContain('navigate("/login")');
    expect(landing).not.toContain("/login?trial=1");
    expect(login).toContain('requested === "signup" ? "signup"');
  });

  it("keeps the public page commercial rather than operational", () => {
    expect(landing).toContain('aria-label="التعريف بالمنصة"');
    expect(landing).toContain("قدرات مختلفة لكل قطاع، ونواة تشغيل واحدة");
    expect(landing).toContain("من التشغيل اليومي إلى الأتمتة والذكاء");
    expect(landing).not.toContain("requiredModule");
    expect(landing).not.toContain("requiredPermission");
    expect(landing).not.toContain("TENANT_ACTIONS");
  });

  it("shows only the selected email sign-in form", () => {
    expect(login).toContain('useState<"password" | "otp" | null>(null)');
    expect(login).toContain('loginMethod === "password"');
    expect(login).toContain("<PasswordLogin");
    expect(login).toContain('loginMethod === "otp"');
    expect(login).toContain("<EmailOtpLogin");
    expect(login).toContain("اختيار طريقة أخرى");
    expect(login).not.toContain("يظهر Google تلقائياً");
  });

  it("keeps all real authentication methods without exposing raw provider blockers", () => {
    for (const required of [
      "/api/auth/oauth/google",
      "msOAuth.getLoginUrl",
      "/api/auth/login",
      "/api/auth/request-otp",
      "/api/auth/verify-otp",
    ]) {
      expect(login).toContain(required);
    }
    expect(login).not.toMatch(/<li key=\{code\}>/);
  });

  it("keeps the tenant owner home progressive and hides unauthorized destinations", () => {
    expect(tenantOwner).toContain(".slice(0, 6)");
    expect(tenantOwner).toContain("active.choices.slice(0, 5)");
    expect(tenantOwner).toContain("اختر ما تريد إنجازه داخل مؤسستك");
    expect(tenantOwner).toContain("requiredModule");
    expect(tenantOwner).toContain("requiredPermission");
    expect(tenantOwner).toContain("permissions.has(choice.requiredPermission)");
    expect(tenantOwner).toContain("تعرض HRB الوظائف المفعلة فقط");
  });

  it("does not repeat tenant command destinations", () => {
    const paths = Array.from(tenantOwner.matchAll(/\{\s*path:\s*"([^"]+)"/g)).map(match => match[1]);
    expect(paths.length).toBeGreaterThan(0);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("keeps internal business classification out of the customer home and navigation", () => {
    for (const source of [tenantOwner, navigation]) {
      for (const hidden of ["مصنع", "مزرعة", "لوجست", "سوبرماركت", "تجزئة", "القطاعات التشغيلية"]) {
        expect(source).not.toContain(hidden);
      }
    }
    expect(tenantOwner).not.toContain("/setup/template");
    expect(tenantOwner).not.toContain("businessActivity");
    expect(navigation).not.toContain("businessActivity");
  });

  it("reuses existing guarded destinations instead of adding a parallel application", () => {
    for (const route of [
      "/retail/pos",
      "/inventory/count",
      "/accounting/invoices",
      "/hr/employees",
      "/integrations",
      "/monitoring",
      "/settings",
    ]) {
      expect(tenantOwner).toContain(route);
    }
    expect(tenantOwner).not.toMatch(/\bfetch\s*\(/);
    expect(tenantOwner).not.toContain("localStorage");
  });

  it("keeps the platform owner surface progressive, decision-oriented, and free of executor names", () => {
    for (const label of ["القرارات العاجلة", "المؤسسات والخدمات", "الاشتراكات", "صحة المنصة", "الجاهزية"]) {
      expect(platformOwner).toContain(label);
    }
    expect(platformOwner).toContain("OWNER_GOALS.slice(0, 5)");
    expect(platformOwner).toContain("activeGoal.choices.slice(0, 5)");
    expect(platformOwner).toContain("إدارة منصة HRB");
    expect(platformOwner).toContain("إدارة المؤسسات والخدمات والتكاملات من واجهة واحدة");
    expect(platformOwner).not.toContain("ماذا تريد أن تنجز؟");
    expect(platformOwner).toContain('to: "/admin/tenants"');
    expect(platformOwner).not.toContain('to: "/admin/platform"');
    expect(platformOwner).not.toContain("modules.listTenants.useQuery");
    expect(platformOwner).not.toContain("platformMonitor.status.useQuery");
    expect(platformOwner).not.toContain("tenantConfig.useQuery");
    for (const hidden of ["n8n", "Codex", "Manus", "EXECUTION_READY"]) {
      expect(platformOwner).not.toContain(hidden);
    }
  });

  it("keeps subscription control progressive and hides automation internals", () => {
    for (const label of ["الخدمات الحالية", "إدارة الحزم", "حماية الاستهلاك", "صحة الخدمات"]) {
      expect(subscriptionControl).toContain(label);
    }
    expect(subscriptionControl).toContain("services.slice(page * 5, page * 5 + 5)");
    for (const hidden of ["automationLanes", "agentConsoleUrl", "aiProvidersUrl", "n8n"]) {
      expect(subscriptionControl).not.toContain(hidden);
    }
  });

  it("collapses platform health to one result with one refresh action", () => {
    for (const label of [
      "نسبة اكتمال سجل التنفيذ",
      "تحديث الآن",
      "أول عائق يحتاج الانتباه",
      "فتح السجل الكامل عند الحاجة",
    ]) {
      expect(platformMonitor).toContain(label);
    }
    expect(platformMonitor).toContain("data.blocked[0]");
    expect(platformMonitor).toContain("data.active[0]");
    expect(platformMonitor).not.toContain("المشكلات المهمة");
    expect(platformMonitor).not.toContain("فحص الجاهزية");
    for (const hidden of ["HRB705_SSH", "POSTGRES_RUNNING", "DB_CONNECTION", "LIVE_SYNC", "GitHub SHA", "فحص الترابط الفعلي", "اسأل مراقب المنصة"]) {
      expect(platformMonitor).not.toContain(hidden);
    }
  });

  it("keeps command center limited to owner decisions instead of explaining the engine", () => {
    for (const label of ["القرارات العاجلة", "ما يحتاج قرارك", "المؤسسات", "الاشتراكات", "الجاهزية"]) {
      expect(commandCenter).toContain(label);
    }
    expect(commandCenter).toContain("blocked.slice(0, 5)");
    expect(commandCenter).not.toContain("modules.listTenants.useQuery");
    for (const hidden of ["HRB FIB", "fibLoop", "طريقة التنفيذ", "Sparkles", "n8n", "Codex", "Manus"]) {
      expect(commandCenter).not.toContain(hidden);
    }
  });

  it("redirects the obsolete read-only jobs command center to the single owner command surface", () => {
    expect(legacyCommandCenter).toContain('<Navigate to="/command" replace />');
    expect(legacyCommandCenter).not.toContain("/api/command-center/jobs");
    expect(legacyCommandCenter).not.toContain("لا توجد مهام مسجلة");
  });

  it("keeps one canonical role-aware navigation shell with obvious home and logout", () => {
    expect(layout).toContain('from "react-router-dom"');
    expect(layout).toContain("buildEnterpriseNavigation");
    expect(layout).toContain('aria-label="الرئيسية"');
    expect(layout).toContain('aria-label="تسجيل الخروج"');
    expect(layout).toContain("await logout()");
    expect(layout).not.toContain('from "wouter"');
    expect(layout).not.toContain("bottomNavItems");

    expect(navigation).toContain("requiredModule");
    expect(navigation).toContain("requiredPermissions");
    expect(navigation).toContain("platformOwnerOnly");
    expect(navigation).toContain("buildEnterpriseNavigation");
    expect(navigation).not.toContain("/locations/factories");
    expect(navigation).not.toContain("/locations/farms");
    expect(navigation).not.toContain("/locations/stores");
  });

  it("makes the root dashboard the role-aware one-tap entry instead of another sector/KPI hub", () => {
    expect(dashboard).toContain('import AdminDashboard from "./admin/AdminDashboard"');
    expect(dashboard).toContain("return <AdminDashboard />");
    for (const removed of ["/hub", "SECTOR_SHORTCUTS", "KPICard", "المهام والموافقات", "القطاعات المفعّلة"]) {
      expect(dashboard).not.toContain(removed);
    }
  });

  it("uses the HRB blue palette without green entry-surface styling", () => {
    for (const source of [login, tenantOwner, platformOwner, subscriptionControl, platformMonitor, commandCenter, layout, landing, dashboard]) {
      expect(source).not.toMatch(/\b(?:bg|text|border|from|to)-(?:green|emerald|teal|cyan)-/);
    }
  });
});
