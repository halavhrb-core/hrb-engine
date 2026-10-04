import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const source = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("tenant operations advisor contract", () => {
  it("registers one tenant-scoped advisor route behind the dashboard shell", () => {
    const app = source("client/src/App.tsx");
    const routers = source("server/routers.ts");
    const rbac = source("server/auth/rbac.ts");

    expect(app).toContain('const TenantAdvisorPage = lazy(() => import("./pages/TenantAdvisorPage"))');
    expect(app).toContain('<Route path="advisor" element={<TenantAdvisorPage />} />');
    expect(routers).toContain('import { tenantAdvisorRouter } from "./routers/tenantAdvisor"');
    expect(routers).toContain("tenantAdvisor: tenantAdvisorRouter");
    expect(rbac).toContain('"/advisor": "dashboard"');
    expect(rbac).toContain('"/smart-capture": "dashboard"');
  });

  it("keeps status tenant-derived and the AI call behind admission, consent and privacy gates", () => {
    const router = source("server/routers/tenantAdvisor.ts");

    expect(router).toContain("status: tenantProcedure.query");
    expect(router).toContain("WHERE id = ${tenantId}");
    expect(router).toContain("WHERE tenant_id = ${tenantId}");
    expect(router).toContain("await assertLegalDataAdmission(ctx.tenantId)");
    expect(router).toContain('status: "LOCAL_READY"');
    expect(router).toContain('provider: "HRB Internal"');
    expect(router).toContain('await assertUserConsent(ctx.tenantId, ctx.user.id, "ai_external_processing")');
    expect(router).toContain("assertExternalTextAllowed(joinedExternalText, true)");
    expect(router).toContain("tenant_id: ctx.tenantId");
    expect(router).toContain('agent_id: "tenant-operations-advisor"');
    expect(router).toContain('messageContentStored: false');
  });

  it("rejects general chat and instructs the model to remain operational", () => {
    const router = source("server/routers/tenantAdvisor.ts");

    expect(router).toContain("if (!businessScope(input.message))");
    expect(router).toContain('status: "OUT_OF_SCOPE"');
    expect(router).toContain("هذه الدردشة مخصصة لتشغيل مؤسستك واستخدام HRB فقط");
    expect(router).toContain("لا تتحول إلى دردشة عامة");
    expect(router).toContain("لا تخترع بيانات المؤسسة");
  });

  it("replaces the supermarket-specific subscriber landing with live tenant guidance", () => {
    const dashboard = source("client/src/pages/SubscriberDashboard.tsx");

    expect(dashboard).toContain("trpc.modules.current.useQuery");
    expect(dashboard).toContain("trpc.tenantAdvisor.status.useQuery");
    expect(dashboard).toContain('path: "/advisor"');
    expect(dashboard).toContain('path: "/smart-capture"');
    expect(dashboard).toContain('path: isFactory ? "/sectors/manufacturing" : "/inventory"');
    expect(dashboard).not.toContain("ابدأ إدارة السوبرماركت");
    expect(dashboard).not.toContain("تقسيم أقسام المتجر");
  });

  it("shows capture readiness before allowing a real capture session", () => {
    const capture = source("client/src/pages/SmartCapturePage.tsx");

    expect(capture).toContain("trpc.tenantAdvisor.status.useQuery");
    expect(capture).toContain("readiness.data.capture.startAllowed");
    expect(capture).toContain("readiness.data.capture.storageConfigured");
    expect(capture).toContain("readiness.data.admission.allowed");
    expect(capture).toContain('capture="environment"');
    expect(capture).not.toContain("إكمال تفعيل المؤسسة</a>");
  });
});
