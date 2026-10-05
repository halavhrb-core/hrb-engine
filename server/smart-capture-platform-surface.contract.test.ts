import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { getModuleForRoute } from "./auth/rbac";
import { isPlatformOwnerRoute } from "../shared/platform-owner-routes";
import { scopedActivityModules } from "./auth/tenantActivity";
import { MODULE_CODES } from "../shared/enterprise-modules";

const root = process.cwd();
const landing = readFileSync(resolve(root, "client/src/pages/LandingPage.tsx"), "utf8");
const hub = readFileSync(resolve(root, "client/src/pages/SectorHub.tsx"), "utf8");
const capture = readFileSync(resolve(root, "client/src/pages/SmartCapturePage.tsx"), "utf8");
const customerOnboarding = readFileSync(resolve(root, "client/src/components/OnboardingWizardV56.tsx"), "utf8");
const templateRouter = readFileSync(resolve(root, "server/routers/sectorTemplateSetup.ts"), "utf8");
const app = readFileSync(resolve(root, "client/src/App.tsx"), "utf8");
const owner = readFileSync(resolve(root, "client/src/pages/admin/PlatformOwner.tsx"), "utf8");
const router = readFileSync(resolve(root, "server/routers/smartCapture.ts"), "utf8");
const tasks = readFileSync(resolve(root, "client/src/pages/TaskCenter.tsx"), "utf8");
const reports = readFileSync(resolve(root, "client/src/pages/ReportsCenter.tsx"), "utf8");
const roles = readFileSync(resolve(root, "client/src/pages/admin/Roles.tsx"), "utf8");
const onboarding = readFileSync(resolve(root, "server/routers/businessOnboarding.ts"), "utf8");

describe("smart capture platform surface and tenant service isolation", () => {
  it("keeps sector catalogs and activity selection off the public landing page", () => {
    expect(landing).not.toContain("GuestAgentGuide");
    expect(landing).not.toContain("القطاعات المدعومة");
    expect(landing).not.toContain("/sectors/logistics");
    expect(landing).not.toContain("وكيل المزارع");
    expect(landing).toContain("منصة HRB لإدارة الأعمال");
    expect(landing).toContain("لماذا HRB؟");
    expect(landing).toContain("الخدمات العامة");
    expect(landing).toContain("الثقة والأمان");
    expect(landing).toContain("كيف تعمل المنصة؟");
    expect(landing).toContain('navigate("/login?mode=signup")');
    expect(landing).not.toContain("اختر نشاط مؤسستك");
    expect(landing).not.toContain("ماذا تريد أن تنجز؟");
    for (const hidden of ["سوبرماركت", "مصنع", "لوجستيات", "مزرعة"]) {
      expect(landing).not.toContain(hidden);
    }
  });

  it("renders only tenant-enabled services instead of advertising unavailable ones", () => {
    expect(hub).toContain("availableSectors");
    expect(hub).toContain("enabled.includes(sector.moduleCode)");
    expect(hub).toContain("permissions.includes(sector.permission)");
    expect(hub).not.toContain("unavailableSectors");
    expect(hub).not.toContain("غير متاح لحسابك");
    expect(hub).not.toContain('path: "/admin/platform"');
  });

  it("keeps factory scope free of unrelated agriculture, logistics and retail modules", () => {
    const factory = scopedActivityModules(MODULE_CODES, "FACTORY");
    expect(factory).toContain("dashboard");
    expect(factory).toContain("manufacturing");
    expect(factory).toContain("monitoring");
    expect(factory).not.toContain("agriculture");
    expect(factory).not.toContain("logistics");
    expect(factory).not.toContain("retail");
  });

  it("scopes smart-capture site types to the tenant activity template", () => {
    expect(capture).toContain("TARGET_TYPES_BY_TEMPLATE");
    expect(capture).toContain('FACTORY: ["factory", "warehouse", "facility"]');
    expect(capture).toContain('FARM_AGRICULTURE: ["farm", "warehouse", "facility"]');
    expect(capture).toContain("allowedTargetOptions.map");
  });

  it("auto-configures unified services from the submitted business profile without sector selection", () => {
    expect(customerOnboarding).toContain("businessDescription");
    expect(customerOnboarding).toContain("productsOrServices");
    expect(customerOnboarding).toContain("autoConfigureFromProfile");
    expect(customerOnboarding).toContain("دون أن تختار قطاعاً أو قالباً");
    expect(customerOnboarding).not.toContain('navigate("/setup/template")');
    expect(app).toContain('<Route path="setup/template" element={<Navigate to="/onboarding" replace />} />');
    expect(templateRouter).toContain("autoConfigureFromProfile:");
    expect(templateRouter).toContain("AUTO_BUSINESS_PROFILE");
    expect(templateRouter).toContain("customerSelectedSector: false");
    expect(templateRouter).toContain("AUTO_OPERATIONAL_ADDONS");
  });

  it("filters shared tenant screens and roles by the services actually enabled for the tenant", () => {
    expect(tasks).toContain("visibleSectorFilters");
    expect(tasks).toContain('enabled.has("logistics")');
    expect(tasks).toContain('enabled.has("construction")');
    expect(reports).toContain("availableReportTypes");
    expect(reports).toContain('requiredModule: "logistics"');
    expect(reports).toContain('enabledModules.includes("logistics")');
    expect(roles).toContain("visiblePermissions");
    expect(roles).toContain("PERMISSION_MODULE");
    expect(onboarding).toContain("role_template_keys");
    expect(onboarding).toContain("configuredKeys.has");
  });

  it("exposes smart capture to tenants through the dashboard core and gives the owner a protected readiness check", () => {
    expect(app).toContain('<Route path="smart-capture" element={<SmartCapturePage />} />');
    expect(getModuleForRoute("/smart-capture")).toBe("dashboard");
    expect(app).toContain('<Route path="admin/smart-capture-readiness" element={<SmartCaptureReadinessPage />} />');
    expect(getModuleForRoute("/admin/smart-capture-readiness")).toBe("admin");
    expect(isPlatformOwnerRoute("/admin/smart-capture-readiness")).toBe(true);
    expect(owner).toContain('to: "/admin/smart-capture-readiness"');
    expect(router).toContain("platformReadiness: platformOwnerProcedure.query");
    expect(router).toContain("coreFeatureEnabled: true");
  });
});
