BACKEND_STRUCTURE.md

هيكل الواجهة الخلفية = Backend Structure

1. Purpose = الغرض

هذا الملف يوضح هيكل مستودع "hrb-backend".

2. Root Files = ملفات الجذر

- "README.md" = تعريف المستودع
- "requirements.txt" = متطلبات Python
- ".env.example" = مثال إعدادات البيئة
- ".gitignore" = منع رفع الملفات الحساسة
- ".dockerignore" = منع ملفات Docker غير المطلوبة
- "Dockerfile" = بناء تطبيق FastAPI
- "docker-compose.yml" = تشغيل PostgreSQL و API محلياً
- "run.sh" = تشغيل التطبيق محلياً
- "LOCAL_RUNBOOK.md" = دليل التشغيل المحلي
- "API_ENDPOINTS.md" = توثيق مسارات API
- "TEST_PLAN.md" = خطة الاختبار
- "SPRINT_1_CHECKLIST.md" = قائمة فحص Sprint 1
- "SPRINT_1_STATUS.md" = حالة Sprint 1
- "SPRINT_1_IMPLEMENTATION_SUMMARY.md" = ملخص التنفيذ
- "CLEANUP_PLAN.md" = خطة التنظيف

3. App Folder = مجلد التطبيق

"app" = مجلد كود الواجهة الخلفية

يحتوي على:

- "main.py" = نقطة تشغيل FastAPI
- "config.py" = إعدادات التطبيق
- "database.py" = اتصال قاعدة البيانات
- "models.py" = نماذج SQLAlchemy
- "schemas.py" = مخططات Pydantic
- "crud.py" = عمليات القراءة والكتابة
- "routers.py" = مسارات API
- "auth.py" = المصادقة
- "security.py" = التوكن والتشفير
- "guards.py" = حماية المسارات
- "tenant_security.py" = منع خلط المستأجرين
- "rbac.py" = الصلاحيات
- "audit.py" = سجل التدقيق
- "risk.py" = محرك المخاطر
- "services.py" = خدمات داخلية
- "storage.py" = حفظ الملفات محلياً
- "document_reader.py" = تصنيف المستندات
- "intake.py" = قرار إدخال المستند
- "document_workflow.py" = تدفق رفع المستند
- "extraction.py" = استخراج مبدئي بدون OCR أو AI
- "extraction_workflow.py" = تدفق استخراج المستند
- "approval_workflow.py" = تدفق الموافقات
- "health.py" = فحص الصحة
- "smoke.py" = فحص سريع
- "constants.py" = الثوابت
- "exceptions.py" = الأخطاء

4. Database Folder = مجلد قاعدة البيانات

- "database/migrations/001_core_mvp_schema.sql"

هذا أول مخطط قاعدة بيانات للـ MVP الداخلي.

5. Scripts Folder = مجلد السكربتات

- "scripts/apply_migration.py"
- "scripts/seed_owner.py"
- "scripts/bootstrap_local.py"
- "scripts/import_check.py"
- "scripts/smoke_check.py"
- "scripts/structure_check.py"

6. Current Rule = القاعدة الحالية

هذا المستودع للتطوير الداخلي فقط.

لا إنتاج.
لا بيانات حقيقية.
لا تكامل خارجي.
لا دفع.
لا ZATCA.
لا GPS.
لا كاميرات.
لا بث حي.
لا OCR.
لا قرار AI نهائي.

7. End = انتهى

انتهى.
