// Run: node --test scripts/merchant-advisor-policy.test.mjs
// Uses native type stripping on Node >=22; Node 20 uses the repository's TypeScript.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";

const root = new URL("../", import.meta.url);
const source = readFileSync(new URL("shared/merchant-advisor-policy.ts", root), "utf8");
const javascript = typeof nodeModule.stripTypeScriptTypes === "function"
  ? nodeModule.stripTypeScriptTypes(source)
  : (await import("typescript")).transpileModule(source, {
      compilerOptions: { target: 9, module: 99 },
    }).outputText;
const { businessScope, MERCHANT_ADVISOR_POLICY } =
  await import("data:text/javascript;base64," + Buffer.from(javascript).toString("base64"));

for (const text of [
  "ألوان الملصقات", "حرارة الثلاجة", "الفريزر لا يبرد", "المكيف لا يبرد",
  "الكهرباء مرتفعة", "نظافة الأرضيات", "الزجاج مكسور", "البضايع تالفة",
  "محفظة مفقودة", "الواجهة الخارجية", "QR", "Scan BARCODE", "WhatsApp",
  "استراتيجية المشاريع", "كتالوج المتجر", "مخزون المصنع", "ميزان المراجعة",
  "أَلْوَانُ الْمُلْصَقَات", "فحص إنارة المحل", "QR: تعريف",
]) test("routes merchant topic: " + text, () => assert.equal(businessScope(text), true));

for (const text of ["", "   ", "ما عاصمة فرنسا؟", "اشرح دوران القمر", "qrx", "eqrfoo", "mybarcodepassword"])
  test("rejects unrelated topic: " + JSON.stringify(text), () => assert.equal(businessScope(text), false));

test("policy preserves evidence, category and control boundaries", () => {
  const policy = MERCHANT_ADVISOR_POLICY.join("\n");
  for (const expected of ["وردي غامق للأجهزة", "أزرق للمنتجات", "أصفر للخدمة", "اللون تصنيف",
    "دعوة الربط المؤقتة", "قراءة تحقق", "حدود حماية محلية"]) assert.ok(policy.includes(expected));
});

test("existing router uses the policy behind the existing consent and privacy guards", () => {
  const router = readFileSync(new URL("server/routers/tenantAdvisor.ts", root), "utf8");
  assert.ok(router.includes('from "../../shared/merchant-advisor-policy"'));
  assert.ok(router.includes("if (!businessScope(input.message))"));
  const policyPosition = router.indexOf("...MERCHANT_ADVISOR_POLICY");
  for (const guard of [
    "await handleTenantCommand(ctx,input)",
    "await assertLegalDataAdmission(ctx.tenantId)",
    'await assertUserConsent(ctx.tenantId, ctx.user.id, "ai_external_processing")',
    "assertExternalTextAllowed(joinedExternalText, true)",
  ]) {
    const guardPosition = router.indexOf(guard);
    assert.ok(guardPosition >= 0 && guardPosition < policyPosition, guard);
  }
});
// Router guard assertions are source contracts, not a database/runtime execution test.
