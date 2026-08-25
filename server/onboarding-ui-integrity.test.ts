import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");
const activation = readFileSync(new URL("../client/src/pages/ActivationJourneyPage.tsx", import.meta.url), "utf8");
const settings = readFileSync(new URL("../client/src/pages/Settings.tsx", import.meta.url), "utf8");
const compliance = readFileSync(new URL("../client/src/pages/ComplianceCredentialsPage.tsx", import.meta.url), "utf8");
const rbac = readFileSync(new URL("./auth/rbac.ts", import.meta.url), "utf8");

describe("onboarding UI integrity", () => {
  it("wires the activation and compliance journeys behind the existing settings guard", () => {
    expect(app).toContain('const ActivationJourneyPage = lazy(() => import("./pages/ActivationJourneyPage"));');
    expect(app).toContain('const ComplianceCredentialsPage = lazy(() => import("./pages/ComplianceCredentialsPage"));');
    expect(app).toContain('<Route path="activation" element={<ActivationJourneyPage />} />');
    expect(app).toContain('<Route path="compliance/credentials" element={<ComplianceCredentialsPage />} />');
    expect(app).toContain('<Route element={<RouteGuard moduleCode="settings" />}>');
    expect(rbac).toContain('"/activation": "settings"');
    expect(rbac).toContain('"/compliance/credentials": "settings"');
  });

  it("renders truthful external gates, source mirrors, and legal admission boundaries", () => {
    expect(activation).toContain("EXTERNAL_GATE");
    expect(activation).toContain("بوابة القبول النظامي");
    expect(activation).toContain("لا توجد قاعدة تجربة أو بيانات موازية");
    expect(activation).toContain("لا تزال البيانات الحقيقية مقفلة");
    expect(activation).toContain("مرآة المصدر — قراءة فقط");
    expect(activation).toContain("لا تُدخل رابط قاعدة بيانات أو مفتاح API أو كلمة مرور هنا");
    expect(activation).toContain("تسجيل قراءة فقط");
    expect(activation).toContain("كتابة عكسية");
    expect(activation).not.toContain("تم ربط Google بنجاح");
    expect(activation).not.toContain("تم التحقق من السجل التجاري");
  });

  it("removes static company and compliance claims while exposing an auditable registry", () => {
    for (const forbidden of [
      "XXXXXXXXXX",
      "حي السلي — الرياض",
      "نقل البضائع للغير + نقل خاص",
      "تشفير AES-256",
      "امتثال PDPL (سدايا)",
      "مفعّل",
      "متوافق",
    ]) expect(settings).not.toContain(forbidden);
    expect(settings).toContain("لا تعرض هذه الصفحة اسم منشأة");
    expect(settings).toContain("رحلة تفعيل المنشأة");
    expect(compliance).toContain("المرجع (يخزن كبصمة فقط)");
    expect(compliance).toContain("لا تتحول أي حالة إلى VERIFIED تلقائياً");
  });
});
