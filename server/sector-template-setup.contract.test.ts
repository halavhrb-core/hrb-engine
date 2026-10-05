import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODULE_CODES } from "../shared/enterprise-modules";
import { composeTemplate, dynamicCapabilityRegistry, SECTOR_TEMPLATE_REGISTRY, SETUP_STEP_CODES } from "./sectorTemplates/registry";
import { findDestructiveStatements, findSeedDataStatements } from "./testing/destructiveSql";

const router = readFileSync(new URL("./routers/sectorTemplateSetup.ts", import.meta.url), "utf8");
const onboarding = readFileSync(new URL("./routers/businessOnboarding.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../drizzle/0040_sector_template_setup_engine.sql", import.meta.url), "utf8");
const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const ui = readFileSync(new URL("../client/src/pages/SectorTemplateSetupPage.tsx", import.meta.url), "utf8");
const rbac = readFileSync(new URL("./auth/rbac.ts", import.meta.url), "utf8");

describe("sector template setup engine", () => {
  it("contains the required sector templates and composes canonical modules", () => {
    for (const templateId of [
      "SUPERMARKET_GROCERY", "SPARE_PARTS", "RESTAURANT_BUFFET", "WORKSHOP", "LOGISTICS",
      "GENERAL_TRADING", "SERVICES_OFFICE", "FACTORY", "FARM_AGRICULTURE", "MULTI_BRANCH_COMPANY",
    ]) expect(SECTOR_TEMPLATE_REGISTRY.map((template) => template.id)).toContain(templateId);
    const supermarket = composeTemplate({
      templateId: "SUPERMARKET_GROCERY", businessSize: "SMALL", branchModel: "MULTI_BRANCH", warehouseModel: "CENTRAL_AND_BRANCH",
      posEnabled: true, accountingEnabled: true, deliveryEnabled: true, fleetEnabled: false, hrEnabled: true, complianceEnabled: true,
    });
    expect(supermarket.modules).toEqual(expect.arrayContaining(["retail", "inventory", "purchasing", "accounting", "locations", "logistics", "hr"]));
    const spareParts = composeTemplate({ ...supermarket, templateId: "SPARE_PARTS" });
    expect(spareParts.modules).toEqual(expect.arrayContaining(["inventory", "maintenance", "logistics"]));
    const factory = composeTemplate({
      templateId: "FACTORY", businessSize: "SMALL", branchModel: "SINGLE", warehouseModel: "SINGLE",
      posEnabled: false, accountingEnabled: true, deliveryEnabled: false, fleetEnabled: false, hrEnabled: true, complianceEnabled: true,
    });
    expect(factory.modules).toEqual(expect.arrayContaining(["manufacturing", "crm", "inventory", "purchasing", "accounting", "hr", "locations", "monitoring", "maintenance", "alerts", "integrations", "reports"]));
    expect(factory.modules).not.toContain("retail");
    expect(factory.modules).not.toContain("logistics");
    expect(factory.roleTemplateKeys).toContain("camera_monitor");
    expect(factory.template.suggestedSourceMethods).toContain("CAMERA_NVR");
  });

  it("builds a dynamic bounded capability registry for every canonical module", () => {
    const registry = dynamicCapabilityRegistry();
    expect(registry.map((item) => item.moduleCode)).toEqual([...MODULE_CODES]);
    for (const entry of registry) {
      expect(entry.actions).toEqual(expect.arrayContaining(["VIEW", "CREATE", "EDIT", "APPROVE", "POST", "CANCEL", "EXPORT", "REPORT"]));
      expect(entry.scopeDimensions).toEqual(expect.arrayContaining(["BRANCH", "WAREHOUSE", "DEPARTMENT", "POS", "CAMERA", "ACCOUNT", "COST_CENTER", "VEHICLE", "EMPLOYEE_GROUP", "TIME_WINDOW"]));
    }
  });

  it("persists all ten resumable setup steps and restricts state values", () => {
    expect(SETUP_STEP_CODES).toHaveLength(10);
    for (const step of SETUP_STEP_CODES) expect(migration).toContain(`'${step}'`);
    for (const state of ["NOT_STARTED", "DISCOVERED", "CONNECTED", "SNAPSHOT_COMPLETE", "MAPPED", "VALIDATED", "RECONCILED", "READY", "NEEDS_ATTENTION"]) expect(migration).toContain(`'${state}'`);
    expect(router).toContain("tenant_setup_progress");
    expect(router).toContain("ON CONFLICT (tenant_id, step_code)");
    expect(onboarding).toContain("SELECT step_code, state, summary, evidence_ref, updated_at");
    expect(onboarding).toContain("VEHICLES_GPS");
  });

  it("keeps template application and exception review tenant-bound, admitted, and audited", () => {
    expect(router).toContain("admittedEnterpriseProcedure(\"settings\", \"settings\")");
    expect(router).toContain("admittedEnterpriseProcedure(\"integrations\", \"integrations\")");
    expect(router).toContain("WHERE tenant_id = ${ctx.tenantId}");
    expect(router).toContain("tenant_sector_template_applied");
    expect(router).toContain("SECTOR_TEMPLATE_APPLIED");
    expect(router).not.toContain("platformOwnerProcedure");
  });

  it("uses existing source mirrors and intake evidence without fabricating connection or reconciliation success", () => {
    expect(router).toContain("source_mirror_connections");
    expect(router).toContain("intake_batches");
    expect(router).toContain("intake_reconciliation_runs");
    expect(router).toContain("reviewRequired");
    expect(onboarding).toContain("setupStepForSourceMethod");
    expect(onboarding).toContain("accessMode: \"READ_ONLY\"");
    expect(onboarding).toContain("writeBackEnabled: false");
    expect(router).toContain("autoDiscovery");
    expect(router).toContain("appliedAutomatically: false");
  });

  it("adds only additive non-destructive schema and no seed data", () => {
    expect(migration).toContain("tenant_sector_template_configs");
    expect(migration).toContain("tenant_setup_progress");
    expect(findDestructiveStatements(migration)).toEqual([]);
    expect(findSeedDataStatements(migration)).toEqual([]);
  });

  it("wires a simple RTL activity-selection route through settings RBAC without exposing technical setup internals", () => {
    expect(app).toContain('const SectorTemplateSetupPage = lazy(() => import("./pages/SectorTemplateSetupPage"));');
    expect(app).toContain('<Route path="setup/template" element={<SectorTemplateSetupPage />} />');
    expect(rbac).toContain('"/setup/template": "settings"');
    expect(ui).toContain('dir="rtl"');
    expect(ui).toContain("ما هو نشاط مؤسستك؟");
    expect(ui).toContain("اعتماد النشاط وإظهار خدماتي");
    expect(ui).toContain("configuredBusinessActivityId");
    expect(ui).toContain("visibleTemplates");
    expect(ui).toContain("saveDraft.mutateAsync");
    expect(ui).toContain("applyDraft.mutateAsync");
    expect(ui).toContain("لا تُظهر هذه الاختيارات خدمات إضافية");
    expect(ui).not.toContain("إظهار الخيارات المتقدمة");
    expect(ui).not.toContain("اكتشاف المصادر");
  });
});
