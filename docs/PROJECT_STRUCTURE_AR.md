# HRB — هيكل المشروع وفهم النواة الحالية

## ماذا يقدم المشروع؟

HRB / برق غيث هو مشروع منصة أعمال سعودية أولاً، هدفها أن يرى صاحب العمل كل ما يحتاجه من شاشة واحدة: العملاء، الخدمة، الباقة، الإضافات، التكاملات، الذكاء الاصطناعي، الفواتير، المخزون، الأصول، الشحن، الأدلة، والصلاحيات.

## النواة الناتجة الآن

النواة الناتجة بعد التنظيم ليست غرفة أعمال محددة، بل أساس تشغيل مشترك:

1. **الهوية:** مستخدمون، جلسات، OTP، أدوار.
2. **العزل:** tenant isolation في جداول وrouters الأعمال.
3. **السياسة:** RBAC، صلاحيات، audit، وحوكمة مستقبلية.
4. **التوزيع:** routers وintegrations وseed tables تمهد للغرف والإضافات.

## هيكل الملفات المنظم

```text
backend/                 Scaffold مستقبلي للخادم: api/core/models/schemas/services/utils
frontend/                Scaffold مستقبلي للواجهة: components/pages/services/hooks/utils/styles
deployment/              Scaffold مستقبلي للنشر وملفات التشغيل
client/                  واجهة React/Vite الحالية وواجهات الموبايل واللوحات
server/                  Express/tRPC/Auth/Integrations/Routers الحالي
drizzle/                 Schema وقاعدة البيانات ومigrations
shared/                  الثوابت والأنواع المشتركة
docs/architecture/       الرؤية، Microkernel، السعودية أولاً، blueprint
docs/releases/           تقارير V6.5 وحالة التقدم
patches/                 تعديلات dependencies المحفوظة
```

## أين أجد ماذا؟

| المسار | الاستخدام |
| --- | --- |
| `docs/architecture/HRB_COMPREHENSIVE_REFERENCE_AR.md` | المرجع الأعلى: برق غيث، Microkernel، الدستور، الغرف، الجسور، المحركات |
| `docs/architecture/V6.5_PLATFORM_BLUEPRINT_AR.md` | نموذج العميل → الخدمة → الباقة → الإضافات → التكاملات → AI |
| `docs/architecture/V6.5_KSA_2026_PLATFORM_REVIEW_AR.md` | السعودية أولاً، 2026، منع التضخم، وضمانات عدم إعادة البناء |
| `docs/releases/V6.5_AUDIT_REPORT.md` | تدقيق V6.5: ما يعمل وما ينقص |
| `docs/releases/V6.5_PROGRESS.md` | سجل التقدم المرحلي |
| `docs/ENVIRONMENT_SETUP_AR.md` | إعداد Node/TypeScript والخادم وملفات `.env` والهجرات |
| `backend/README_AR.md` | خريطة هجرة backend من `server/` إلى الهيكل المستقبلي |
| `frontend/README_AR.md` | خريطة هجرة frontend من `client/` إلى الهيكل المستقبلي |
| `deployment/README_AR.md` | خريطة نقل ملفات النشر مستقبلاً دون كسر التشغيل |
| `drizzle/schema.ts` | تعريف جداول قاعدة البيانات الحالية والجديدة |
| `server/routers.ts` | نقطة تجميع tRPC routers |
| `server/routers/` | CRUD للنواة اللوجستية الحالية |
| `server/integrations/` | adapters خارجية معطلة حتى ضبط مفاتيح الإنتاج |

## قاعدة البيانات بعد الإعداد الجديد

تمت إضافة طبقة بيانات للنواة التجارية حتى لا تبقى الخدمات والباقات والإضافات مجرد نصوص في الوثائق:

- `services`: كتالوج الخدمات مثل logistics، spare_parts، ecommerce.
- `packages`: باقات الاشتراك وربطها بالخدمات.
- `addons`: الإضافات مثل الكاشير، الكاميرات، الحساسات، GPS، ZATCA، Salla.
- `package_addons`: الإضافات المسموحة داخل كل باقة.
- `tenant_subscriptions`: اشتراك كل tenant في خدمة وباقة.
- `tenant_enabled_modules`: الوحدات/الإضافات المفعلة لكل tenant.
- `room_registry`: سجل الغرف الثمانية وحالتها.
- `dead_seeds`: البذور الميتة: code/contract/reservation مع شروط التفعيل.
- `evidence_records`: سجل الأدلة للصور والصوت والملفات وروابط QR والباركود.
- `evidence_links`: ربط الأدلة بأي كيان مثل فاتورة، قيد، مخزون، شحنة، أصل.

## قاعدة مهمة للعمل القادم

أي ميزة جديدة يجب تصنيفها قبل بنائها:

1. هل هي مسؤولية نواة؟ إذا لم تكن هوية/عزل/توزيع/سياسة فلا تدخل النواة.
2. هل هي غرفة؟ ضعها في room registry.
3. هل هي إضافة؟ اربطها بـ addons/package_addons.
4. هل هي تكامل؟ اربطها بـ integrations وoutbox لاحقاً.
5. هل هي ذكاء اصطناعي؟ يجب أن ينتج اقتراحاً أو تحويلاً قابلين للمراجعة، لا قراراً نهائياً بلا موافقة.
6. هل تحتاج دليلاً؟ اربطها بـ evidence_records/evidence_links.


## أتمتة n8n والموصلات

- `docs/N8N_CONNECTOR_SETUP_AR.md`: يشرح لماذا لا يمكن تشغيل Docker من هذه البيئة مباشرة، وكيف يتم تشغيل PostgreSQL/Redis عبر n8n أو SSH على VPS يحتوي Docker.
- `docker-compose.n8n.dev.yml`: ملف اختياري لتشغيل n8n نفسه في بيئة تطوير أو VPS عند توفر Docker.

## تقرير الفحص الأمني والهندسي الأخير

- `docs/releases/V6.5_SECURITY_ENGINEERING_AUDIT_AR.md`: نتيجة معالجة تحذيرات البناء، والفحص الأمني والبرمجي والهندسي، وقائمة النواقص المتبقية كعمل تجاري لا كأدوات.
