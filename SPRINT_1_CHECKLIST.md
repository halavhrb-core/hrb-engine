SPRINT_1_CHECKLIST.md

قائمة فحص Sprint 1 = Sprint 1 Checklist

1. Goal = الهدف

تأسيس Backend داخلي أولي لمنصة HRB.

لا إنتاج.
لا بيانات حقيقية.
لا تكامل خارجي.

2. Repository = المستودع

"hrb-backend" = مستودع الواجهة الخلفية

3. Created = ما تم إنشاؤه

- "app" = مجلد التطبيق
- "database/migrations" = مجلد قاعدة البيانات
- "scripts" = مجلد السكربتات
- "README.md"
- "requirements.txt"
- ".env.example"
- ".gitignore"
- ".dockerignore"
- "Dockerfile"
- "docker-compose.yml"
- "run.sh"
- "LOCAL_RUNBOOK.md"
- "API_ENDPOINTS.md"
- "TEST_PLAN.md"

4. App Files = ملفات التطبيق

- "app/__init__.py"
- "app/config.py"
- "app/database.py"
- "app/models.py"
- "app/schemas.py"
- "app/crud.py"
- "app/routers.py"
- "app/main.py"
- "app/security.py"
- "app/dependencies.py"
- "app/guards.py"
- "app/tenant_security.py"
- "app/audit.py"
- "app/rbac.py"
- "app/risk.py"
- "app/services.py"
- "app/constants.py"
- "app/exceptions.py"
- "app/health.py"
- "app/auth.py"
- "app/smoke.py"
- "app/storage.py"
- "app/document_reader.py"
- "app/intake.py"
- "app/document_workflow.py"
- "app/extraction.py"
- "app/extraction_workflow.py"
- "app/approval_workflow.py"

5. Scripts = السكربتات

- "scripts/__init__.py"
- "scripts/apply_migration.py"
- "scripts/seed_owner.py"
- "scripts/bootstrap_local.py"
- "scripts/import_check.py"
- "scripts/smoke_check.py"
- "scripts/structure_check.py"

6. Database = قاعدة البيانات

- "database/migrations/001_core_mvp_schema.sql"

الجداول الأساسية:

1. "tenants" = المستأجرون
2. "organizations" = المنظمات
3. "branches" = الفروع
4. "users" = المستخدمون
5. "roles" = الأدوار
6. "permissions" = الصلاحيات
7. "user_roles" = أدوار المستخدمين
8. "documents" = المستندات
9. "document_extractions" = استخراج المستندات
10. "review_cases" = حالات المراجعة
11. "audit_logs" = سجلات التدقيق
12. "approvals" = الموافقات

7. Current API = مسارات API الحالية

- "GET /health"
- "GET /smoke"
- "POST /api/v1/auth/login"
- "POST /api/v1/tenants"
- "GET /api/v1/tenants"
- "POST /api/v1/organizations"
- "GET /api/v1/tenants/{tenant_id}/organizations"
- "POST /api/v1/branches"
- "GET /api/v1/tenants/{tenant_id}/branches"
- "POST /api/v1/users"
- "GET /api/v1/tenants/{tenant_id}/users"
- "POST /api/v1/roles"
- "GET /api/v1/tenants/{tenant_id}/roles"
- "POST /api/v1/permissions"
- "GET /api/v1/tenants/{tenant_id}/permissions"
- "POST /api/v1/documents"
- "GET /api/v1/tenants/{tenant_id}/documents"
- "POST /api/v1/documents/upload"
- "POST /api/v1/documents/{document_id}/extract"
- "POST /api/v1/document-extractions"
- "POST /api/v1/review-cases"
- "GET /api/v1/tenants/{tenant_id}/review-cases"
- "POST /api/v1/audit-logs"
- "POST /api/v1/approvals"
- "POST /api/v1/approvals/decision"
- "GET /api/v1/tenants/{tenant_id}/approvals"

8. Disabled Now = غير مفعل الآن

- لا إنتاج.
- لا بيانات حقيقية.
- لا دفع.
- لا ZATCA.
- لا بنوك.
- لا تأمين.
- لا GPS حي.
- لا كاميرات.
- لا بث حي.
- لا AR.
- لا تكامل خارجي.
- لا قرار نهائي للذكاء الاصطناعي.

9. Pending Cleanup = تنظيف مؤجل

يجب حذف المسارات الخاطئة إن بقيت:

- "__init__.py" في الجذر
- "config.py" في الجذر
- "app/app"
- أي ملف زائد مثل "ملفي" أو "ملفي2"

10. Status = الحالة

"Sprint 1" = قيد التنفيذ

لم يغلق بعد.

11. End = انتهى

انتهى.
