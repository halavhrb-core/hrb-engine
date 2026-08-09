# HRB — إعداد البيئة والخادم وقاعدة البيانات

## 1. لغة البرمجة والحزم

- **Node.js/TypeScript:** التطبيق الحالي يعمل عبر Node وTypeScript.
- **Frontend:** React + Vite.
- **Backend:** Express + tRPC.
- **Database ORM:** Drizzle ORM مع MySQL.
- **Package manager:** pnpm.

## 2. ملفات البيئة الحساسة

1. انسخ `.env.example` إلى `.env.local` للتطوير المحلي أو `.env.production` للإنتاج.
2. لا ترفع ملفات `.env` الحقيقية إلى Git.
3. أهم المتغيرات المطلوبة للإنتاج:
   - `DATABASE_URL`
   - `JWT_SECRET`
   - `APP_URL`
   - `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` إذا كان OTP عبر البريد.
   - مفاتيح التكاملات عند التفعيل: ZATCA, GPS, WhatsApp, TGA.

## 2.1 قالب بيئة FastAPI المستقبلي

المسار الجديد `backend/` له قالب مستقل حتى لا نخلط بين قاعدة Node/MySQL الحالية وقاعدة FastAPI/PostgreSQL المستقبلية:

```bash
cd backend
cp .env.example .env
```

القيم الأساسية في `backend/.env.example` هي: `DATABASE_URL=postgresql://user:pass@localhost:5432/hrb_db`, `REDIS_URL`, `SECRET_KEY`, `ALGORITHM`, مدد access/refresh token، إعدادات SMTP للـ OTP، `FRONTEND_URL`, وبيانات المدير الافتراضي. يجب تغيير الأسرار وكلمة مرور المدير قبل أي نشر فعلي.

## 3. تشغيل الخادم

```bash
pnpm install
pnpm dev
```

الخادم يستمع افتراضياً على `PORT=3000`، ويجهز Express/tRPC لاستقبال الطلبات، بينما تعمل التكاملات الخارجية في وضع disabled إلى أن تُضبط مفاتيحها.

## 4. إعداد قاعدة البيانات

```bash
cp .env.example .env.local
# عدل DATABASE_URL في .env.local أو صدره في shell
DATABASE_URL="mysql://user:password@host:3306/hrb" pnpm db:migrate
```

أوامر قاعدة البيانات:

| الأمر | الاستخدام |
| --- | --- |
| `pnpm db:generate` | توليد migration من `drizzle/schema.ts` |
| `pnpm db:migrate` | تطبيق migrations على قاعدة MySQL المحددة في `DATABASE_URL` |
| `pnpm db:setup` | alias لتطبيق migrations بعد ضبط `DATABASE_URL` |
| `pnpm db:push` | مسار قديم يولد ثم يهاجر، ويجب استخدامه بحذر في الإنتاج |


## 4.1 تشغيل PostgreSQL وRedis للتطوير المحلي

للمسار المستقبلي FastAPI/PostgreSQL يمكن تشغيل الاعتماديات محلياً من جذر المشروع بدون تثبيت PostgreSQL أو Redis مباشرة على الجهاز:

```bash
docker compose -f docker-compose.dev.yml up -d
```

الملف يشغّل PostgreSQL على `localhost:5432` وRedis على `localhost:6379` بقيم متطابقة مع `backend/.env.example`. هذا الملف للتطوير فقط ولا يستبدل `docker-compose.yml` الخاص بالنشر.

## 5. نموذج البيانات الأساسي

طبقات البيانات الحالية:

1. **Auth/Core:** المستخدمون، الجلسات، OTP، audit، role permissions.
2. **Business logistics:** العملاء، المركبات، السائقون، الشحنات، الرحلات، التتبع، المواقع، المصاريف، الفواتير، الأجهزة، المستندات.
3. **Platform kernel:** الخدمات، الباقات، الإضافات، اشتراكات tenants، الوحدات المفعلة، الغرف، البذور الميتة، الأدلة وروابطها.

## 6. العلاقات المنطقية المهمة

- `packages.serviceId` يربط الباقة بالخدمة.
- `package_addons.packageId/addonId` يحدد إضافات الباقة.
- `tenant_subscriptions.tenantId/serviceId/packageId` يحدد اشتراك العميل.
- `tenant_enabled_modules.tenantId/moduleCode` يحدد ما يعمل لكل tenant.
- `evidence_links.evidenceId/entityType/entityId` يربط الأدلة بأي كيان أعمال.

## 7. ما لا يتم تلقائياً هنا

لا يتم تطبيق migrations على خادم حقيقي داخل هذه البيئة لأن ذلك يتطلب `DATABASE_URL` فعلياً وصلاحية اتصال بقاعدة الإنتاج. تم تجهيز migration والـ schema، والتطبيق الفعلي يتم بالأوامر أعلاه في بيئة الخادم.
