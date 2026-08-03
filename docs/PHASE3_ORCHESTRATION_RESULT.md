# نتيجة إضافة نواة Phase 3 Orchestration

تمت إضافة ملفات نواة الخدمات المؤسسية إلى مستودع `hrb-engine` على فرع
`hrb-phase3-orchestration`، دون دمجها في `main` ودون نشرها إلى الإنتاج.

## الملفات المضافة

- `server/platform/governance.ts`: عزل المستأجر، وRBAC، وpagination، والتحكم
  في الإصدار، وواجهة outbox للأحداث.
- `server/platform/business.ts`: حدود الائتمان، ودورة اعتماد العقود، وحفظ
  الإصدارات المعتمدة.
- `server/platform/workforce.ts`: التحقق من الإجازات، وخصوصية قسائم الرواتب،
  وحالة موصلات الامتثال السعودي.
- `server/platform/operations.ts`: تقدم المشروع، وضوابط BOQ، والاحتجاز.
- `server/platform/integrations.ts`: تجزئة مفاتيح API، وعزلها، والتحقق من
  توقيع webhooks ومنع replay، وبوابة اعتماد إجراءات AI.
- `server/platform/readiness.ts`: بوابات جاهزية مبنية على الأدلة.
- `server/platform/platform.test.ts`: اختبارات قبول النواة السابقة.

## التحقق

النتيجة مثبتة بالأوامر التالية، ولا تُعد ناجحة في أي تشغيل لاحق إلا إذا أعادت
الأوامر رمز خروج `0`:

```bash
pnpm test
pnpm check
pnpm build
git diff --check
```

لا يحتوي هذا التقرير على بيانات اعتماد، ولا يعني أن أي adapter خارجي أصبح
نشطًا؛ تظل الموصلات التي لم تُختبر ببيانات اعتماد رسمية في حالة
`NOT_CONFIGURED`.
