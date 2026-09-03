import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("owner connector catalog UI contract", () => {
  const catalog = read("shared/integration-catalog.ts");
  const page = read("client/src/pages/OwnerConnectorCatalogPage.tsx");
  const app = read("client/src/App.tsx");
  const settings = read("client/src/pages/Settings.tsx");
  const router = read("server/routers/integrations.ts");

  it("lists generic retail choices rather than requiring a named vendor", () => {
    for (const id of ["retail_pos_generic", "retail_erp_generic", "retail_nvr_onvif", "retail_iot_sensor", "retail_local_print_bridge", "retail_signed_export", "retail_custom_readonly"]) expect(catalog).toContain(id);
    expect(catalog).toContain("optionalForTenant: true");
    expect(catalog).toContain("requiresProviderContract");
    expect(page).toContain("لا تُفرض كاميرات أو كاشير أو برنامج محاسبي");
    expect(catalog).toContain("هذا مخرج محلي وليس موصل قراءة");
    expect(catalog).toContain("requiresProviderContract: false");
  });

  it("keeps the device-continuity setup inside the owner catalog without persisting printer access", () => {
    expect(page).toContain("إعداد ذاتي لمالك المؤسسة فقط");
    expect(page).toContain("القارئ السلكي المتصل بالكمبيوتر المتعطل لا ينتقل تلقائياً للجوال");
    expect(page).toContain("لا تحفظ المنصة اسم الطابعة أو عنوان الشبكة أو كلمة مرور الجهاز");
    expect(page).toContain("هذا مخرج طباعة وليس موصل بيانات");
  });

  it("keeps the catalog owner-only in behavior and visible from institution settings", () => {
    expect(app).toContain('path="owner/connector-catalog"');
    expect(settings).toContain('navigate("/owner/connector-catalog")');
    expect(page).toContain("إيقاف الخدمة");
    expect(page).toContain("لا تظهر كلمة مرور أو مفتاح أو فيديو");
  });

  it("does not disclose server configuration or permit a manually asserted active integration", () => {
    expect(router).toContain("Never return config");
    expect(router).toContain('ownerRequestedConnectionStatus = z.enum(["DISABLED", "NOT_CONFIGURED"])');
    expect(page).toContain("لا اتصال مثبت ولا كتابة عكسية من المنصة");
  });
});
