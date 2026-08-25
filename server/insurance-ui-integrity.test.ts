import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const insurancePage = readFileSync(
  new URL("../client/src/pages/insurance/InsurancePage.tsx", import.meta.url),
  "utf8",
);
const app = readFileSync(new URL("../client/src/App.tsx", import.meta.url), "utf8");

describe("insurance UI integrity", () => {
  it("keeps the logistics insurance route behind the logistics module", () => {
    expect(app).toContain('<Route path="insurance" element={<InsurancePage />} />');
    expect(app).toContain('<Route element={<RouteGuard moduleCode="logistics" />}>');
  });

  it("refuses to manufacture insurance records or OTP success in the browser", () => {
    for (const forbidden of [
      "HRB-BG-2026-001",
      "active: true",
      "1_000_000",
      "setTimeout(",
      "handleSendOTP",
      "handleVerifyOTP",
      "otpVerified",
      "API تلقائي عبر n8n",
      "الوثيقة سارية",
    ]) {
      expect(insurancePage).not.toContain(forbidden);
    }

    expect(insurancePage).toContain("INSURANCE_INTEGRATION_NOT_CONFIGURED");
    expect(insurancePage).toContain("لا توجد في المنصة وثيقة مثبتة");
    expect(insurancePage).toContain("التفعيل مقفل بأمان");
    expect(insurancePage).toContain("لا يتم عرض أو إنشاء مطالبات تجريبية");
  });
});
