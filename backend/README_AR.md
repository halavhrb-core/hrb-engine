# Backend scaffold

هذا المجلد يطابق الهيكل المطلوب للمنصة المستقبلية:

```text
backend/app/api
backend/app/core
backend/app/models
backend/app/schemas
backend/app/services
backend/app/utils
backend/tests
```

## الوضع الحالي

الكود العامل حالياً لا يزال في `server/` للأسباب التالية:

- `server/_core/` يحتوي تشغيل Express/tRPC والبيئة والسياق.
- `server/routers/` يحتوي routers الأعمال الحالية.
- `server/auth/` يحتوي OTP والجلسات وRBAC.
- `server/integrations/` يحتوي adapters التكاملات.

## قرار التنظيم

لا ننقل الكود دفعة واحدة حتى لا نكسر build أو imports. هذا المجلد هو scaffold رسمي للهجرة التدريجية، وكل ملف جديد يجب أن يتبع هذا التصنيف:

| المسار المستقبلي | ما يقابله حالياً |
| --- | --- |
| `backend/app/api` | `server/routers` وواجهات Express |
| `backend/app/core` | `server/_core` |
| `backend/app/models` | `drizzle/schema.ts` والنماذج الدائمة |
| `backend/app/schemas` | Zod/input schemas المستقبلية |
| `backend/app/services` | منطق الأعمال الذي لا يجب أن يبقى داخل routers |
| `backend/app/utils` | أدوات مشتركة خاصة بالخادم |
| `backend/tests` | اختبارات backend عند فصلها من الجذر |

## إعداد Python venv

نفّذ الأوامر التالية عند العمل على backend Python scaffold:

```bash
cd backend
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

مجلد `venv/` محلي ومضاف إلى `.gitignore` ولا يجب رفعه إلى Git.


## ملف البيئة الخاص بـ FastAPI

للمسار الجديد في `backend/` استخدم قالب البيئة المحلي التالي:

```bash
cd backend
cp .env.example .env
```

القالب يعتمد أسماء المتغيرات القياسية التي طلبتها مثل `DATABASE_URL`, `REDIS_URL`, `SECRET_KEY`, `SMTP_PASSWORD`, `FRONTEND_URL`, وبيانات المدير الافتراضي. لا ترفع ملف `backend/.env` الحقيقي إلى Git، وغيّر القيم الافتراضية في أي بيئة إنتاج.

`backend/app/core/config.py` يقبل أيضاً بعض الأسماء البديلة المتوافقة مع الإعدادات السابقة مثل `HRB_DATABASE_URL`, `JWT_SECRET`, و`SMTP_PASS` حتى لا ينكسر الدمج التدريجي بين Node backend الحالي وFastAPI scaffold.


## تشغيل PostgreSQL وRedis محلياً عبر Docker Compose

إذا لم تكن PostgreSQL وRedis مثبتة على جهازك، شغّل البنية المحلية الاختيارية من جذر المشروع:

```bash
docker compose -f docker-compose.dev.yml up -d
```

هذا الملف يشغّل خدمتي `postgres` و`redis` للتطوير فقط باستخدام `postgres:14` و`redis:7`. قيم الاتصال مطابقة لـ `backend/.env.example` حتى يعمل `DATABASE_URL=postgresql://user:pass@localhost:5432/hrb_db` و`REDIS_URL=redis://localhost:6379/0` بدون تعديل أثناء التطوير المحلي. لإيقاف الخدمات استخدم:

```bash
docker compose -f docker-compose.dev.yml down
```

## نقطة البداية الحالية

- `backend/app/main.py` ينشئ تطبيق FastAPI scaffold.
- `backend/app/api/health.py` يوفر `/api/health` للتأكد من جاهزية الخادم.
- `backend/app/core/config.py` يقرأ إعدادات Python المستقبلية من أسماء المتغيرات القياسية غير المسبوقة، مع دعم بدائل `HRB_` للتوافق.
- `backend/app/models/base.py` يعرّف `Base` و`BaseModel` المشتركة لكل نماذج SQLAlchemy، مع `id` UUID وحقلي `created_at` و`updated_at`.
- `backend/app/models/user.py` يعرّف نموذج المستخدم وأدواره الأساسية `ADMIN`, `MANAGER`, `DRIVER`, و`CLIENT` لمسار FastAPI.
- `backend/app/models/shipment.py` يعرّف نموذج الشحنات وحالاتها وعلاقات العميل والسائق والمركبة.
- `backend/app/models/vehicle.py` يعرّف نموذج مركبة أولي حتى تكون علاقات الشحنات والأسطول قابلة للتحميل دون مراجع مفقودة.


## طبقة المنطق والمسارات الأولية

- `backend/app/core/database.py` يجهز `engine`, و`SessionLocal`, و`get_db` للاتصال بقاعدة PostgreSQL من إعدادات البيئة.
- `backend/app/core/security.py` يجهز تشفير كلمات المرور وإنشاء/فك JWT حسب `SECRET_KEY` و`ALGORITHM`.
- `backend/app/core/dependencies.py` يجهز `get_current_user` لحماية مسارات API بالتوكن.
- `backend/app/schemas/auth.py` و`backend/app/schemas/shipment.py` يعرّفان عقود Pydantic للمصادقة والشحنات.
- `backend/app/services/auth_service.py` و`backend/app/services/shipment_service.py` يضعان منطق التسجيل/الدخول وإنشاء وتحديث الشحنات خارج طبقة API.
- `backend/app/api/auth.py`, و`shipments.py`, و`users.py`, و`admin.py` تضيف مسارات أولية تحت `/api/v1`.
- `backend/alembic.ini` و`backend/migrations/env.py` يجهزان Alembic لتوليد الهجرات من `Base.metadata` عند توفر PostgreSQL.

## تسجيل الدخول عبر البريد وOTP

مسار المصادقة في FastAPI يعمل على مرحلتين:

1. ترسل الواجهة البريد وكلمة المرور إلى `POST /api/v1/auth/login`؛ وبعد التحقق ينشئ الخادم تحدياً مؤقتاً ويرسل رمزاً من ستة أرقام عبر SMTP.
2. ترسل الواجهة `challenge_id` والرمز إلى `POST /api/v1/auth/verify-otp`؛ وعند نجاح التحقق يصدر الخادم JWT ويعيد بيانات المستخدم.

تُحفظ بصمة HMAC للرمز في Redis بدلاً من الرمز الصريح، وتنتهي خلال خمس دقائق افتراضياً، مع حد لطلبات الإرسال ومحاولات التحقق. اضبط `SMTP_*` و`OTP_*` في `backend/.env` قبل الاختبار، واضبط `VITE_FASTAPI_API_URL` في بيئة الواجهة إذا لم يكن الـ API متاحاً تحت `/api/v1` على نفس النطاق.

## لوحة التحكم الأولية

يوفر `GET /api/v1/dashboard/summary` ملخصاً مباشراً للشحنات والأسطول والمستخدمين مع آخر خمس شحنات. المسار محمي بـ JWT ومتاح فقط لدوري المدير ومسؤول النظام، بينما تختار الواجهة هذه اللوحة تلقائياً للجلسات الصادرة من FastAPI وتحافظ على لوحة tRPC الحالية للجلسات القديمة.

> ملاحظة هندسية: بيانات FastAPI الحالية لا تحتوي `tenant_id` بعد، ولذلك يبقى هذا الملخص لوحة إدارية أولية ولا يجب فتحه لأدوار العملاء. يجب إضافة عزل المستأجر إلى نماذج Python قبل استخدام المسار في تشغيل متعدد العملاء.

## حزم Python المثبتة

تم تثبيت قائمة المتطلبات في `backend/requirements.txt` حسب خط الأساس المطلوب: FastAPI/Uvicorn، SQLAlchemy/Alembic/PostgreSQL، JWT/passlib، Redis/Celery، httpx، pytest، وpydantic settings.

ملاحظة: هذا scaffold مخصص لمسار Python/FastAPI المستقبلي، بينما التطبيق العامل حالياً ما زال Node/Express/tRPC إلى أن يتم قرار الهجرة أو التكامل بين المسارين.
