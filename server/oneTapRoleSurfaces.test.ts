import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const login = readFileSync(resolve(root, "client/src/pages/LoginPage.tsx"), "utf8");
const tenantOwner = readFileSync(resolve(root, "client/src/pages/admin/AdminDashboard.tsx"), "utf8");
const platformOwner = readFileSync(resolve(root, "client/src/pages/admin/PlatformOwner.tsx"), "utf8");
const landing = readFileSync(resolve(root, "client/src/pages/LandingPage.tsx"), "utf8");
const dashboard = readFileSync(resolve(root, "client/src/pages/Dashboard.tsx"), "utf8");
const subscriber = readFileSync(resolve(root, "client/src/pages/SubscriberDashboard.tsx"), "utf8");

describe("one-tap role surfaces", () => {
  it("shows only the selected email sign-in form", () => {
    expect(login).toContain('useState<"password" | "otp" | null>(null)');
    expect(login).toContain('loginMethod === "password" ? <PasswordLogin');
    expect(login).toContain(': <OtpLogin />');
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

  it("limits the tenant owner home to five goals and five choices", () => {
    expect(tenantOwner).toContain(".slice(0, 5)");
    expect(tenantOwner).toContain("اضغط هدفًا واحدًا");
    expect(tenantOwner).toContain("تظهر الخيارات حسب الحزمة والصلاحية المثبتة من الخادم");
    expect(tenantOwner).toContain("requiredModule");
  });

  it("reuses existing guarded destinations instead of adding a parallel application", () => {
    for (const route of [
      "/retail/pos",
      "/inventory/count",
      "/accounting/invoices",
      "/hr/employees",
      "/setup/template",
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
    expect(platformOwner).toContain("اضغط هدفًا واحدًا");
    expect(platformOwner).toContain("العمل التقني يبقى خلف الكواليس");
    expect(platformOwner).toContain('to: "/admin/tenants"');
    expect(platformOwner).not.toContain('to: "/admin/platform"');
    expect(platformOwner).not.toContain("modules.listTenants.useQuery");
    expect(platformOwner).not.toContain("platformMonitor.status.useQuery");
    expect(platformOwner).not.toContain("tenantConfig.useQuery");
    for (const hidden of ["n8n", "Codex", "Manus", "EXECUTION_READY"]) {
      expect(platformOwner).not.toContain(hidden);
    }
  });

  it("uses the HRB blue palette without green entry-surface styling", () => {
    for (const source of [login, tenantOwner, platformOwner, landing, dashboard, subscriber]) {
      expect(source).not.toMatch(/\b(?:bg|text|border|from|to)-(?:green|emerald|teal)-/);
    }
  });
});
