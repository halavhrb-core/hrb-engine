import { describe, expect, it } from "vitest";
import { businessScope, MERCHANT_ADVISOR_POLICY } from "./merchant-advisor-policy";

describe("merchant advisor topic routing", () => {
  it.each([
    "ألوان الملصقات", "حرارة الثلاجة", "الفريزر لا يبرد", "المكيف لا يبرد",
    "الكهرباء مرتفعة", "نظافة الأرضيات", "الزجاج مكسور", "البضايع تالفة",
    "محفظة مفقودة", "الواجهة الخارجية", "QR", "Scan BARCODE", "WhatsApp",
    "استراتيجية المشاريع", "كتالوج المتجر", "مخزون المصنع", "ميزان المراجعة",
    "اعرض الأصول",
    "أَلْوَانُ الْمُلْصَقَات", "فحص إنارة المحل", "QR: تعريف",
  ])("accepts the merchant topic %s without granting execution authority", text => {
    expect(businessScope(text)).toBe(true);
  });
  it.each(["", "   ", "ما عاصمة فرنسا؟", "اشرح دوران القمر", "qrx", "eqrfoo", "mybarcodepassword"])(
    "does not route an unrelated or embedded English token: %s", text => {
      expect(businessScope(text)).toBe(false);
    }
  );
  it("keeps advisory policy explicit about evidence, categories and device limits", () => {
    const policy = MERCHANT_ADVISOR_POLICY.join("\n");
    expect(policy).toContain("وردي غامق للأجهزة");
    expect(policy).toContain("أزرق للمنتجات");
    expect(policy).toContain("أصفر للخدمة");
    expect(policy).toContain("اللون تصنيف");
    expect(policy).toContain("دعوة الربط المؤقتة");
    expect(policy).toContain("قراءة تحقق");
    expect(policy).toContain("حدود حماية محلية");
  });
});
