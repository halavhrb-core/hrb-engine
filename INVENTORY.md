# جرد وتصنيف مستودع hrb-backend

تاريخ الجرد: 2026-07-26
الفرع: `hrb/master-repository-consolidation-v1`
آخر commit: `7d7d91c107ff186102c52fa6cf0e28452701a92a`

---

## التصنيفات

| الرمز | المعنى |
|-------|--------|
| **A** | كود تشغيلي يعمل — يُبقى |
| **B** | توثيق أو تخطيط أو أفكار مفيدة — يُبقى |
| **C** | بنية تحتية وإعدادات تشغيلية — يُبقى |
| **D** | مكرر مع ملف آخر أحدث — يُحذف |
| **E** | وهمي / تجريبي / مؤقت / لا قيمة — يُحذف |

---

## 1. كود تشغيلي حقيقي (A) — 2035 سطر إجمالاً

| الملف | الأسطر | الوصف |
|--------|--------|--------|
| `app/main.py` | 24 | نقطة دخول FastAPI — يسجل الـ routers ويشغل التطبيق |
| `app/routers.py` | 277 | API endpoints كاملة: CRUD لـ tenants, orgs, branches, users, documents, approvals |
| `app/models.py` | 259 | SQLAlchemy models: Tenant, Organization, Branch, User, Role, Document, Approval, AuditLog |
| `app/schemas.py` | 241 | Pydantic schemas لكل الكيانات (Create/Read) |
| `app/crud.py` | 282 | عمليات قاعدة البيانات: إنشاء/قراءة/تحديث لكل الكيانات مع عزل tenant |
| `app/auth.py` | 43 | منطق المصادقة: التحقق من credentials وإصدار token |
| `app/rbac.py` | 53 | التحكم بالوصول حسب الدور: فحص الصلاحيات |
| `app/guards.py` | 56 | حراسات أمنية: tenant isolation + role enforcement |
| `app/security.py` | 59 | تشفير كلمات المرور (bcrypt) + إنشاء/فك JWT |
| `app/services.py` | 49 | خدمات الأعمال: منطق تشغيلي فوق CRUD |
| `app/intake.py` | 41 | استقبال المستندات: validation + preprocessing |
| `app/risk.py` | 33 | تقييم المخاطر: حساب درجة الخطورة |
| `app/audit.py` | 31 | سجل التدقيق: تسجيل كل عملية حساسة |
| `app/tenant_security.py` | 36 | أمن المستأجر: عزل البيانات + فحص الوصول |
| `app/approval_workflow.py` | 65 | سير عمل الموافقات: طلب/قبول/رفض |
| `app/document_reader.py` | 38 | قراءة المستندات: استخراج النص والبيانات |
| `app/document_workflow.py` | 66 | سير عمل المستندات: رفع/مراجعة/اعتماد |
| `app/extraction.py` | 103 | استخراج البيانات: OCR + parsing |
| `app/extraction_workflow.py` | 126 | سير عمل الاستخراج: pipeline كامل |
| `app/storage.py` | 40 | تخزين الملفات: Fernet encryption + path isolation |
| `app/constants.py` | 42 | ثوابت النظام: أدوار، حالات، أنواع |
| `app/exceptions.py` | 29 | استثناءات مخصصة: FileValidationError, TenantAccessDenied |
| `app/dependencies.py` | 42 | اعتماديات FastAPI: get_db, get_current_user |
| `app/config.py` | 18 | إعدادات التطبيق: Pydantic Settings من .env |
| `app/database.py` | 20 | محرك SQLAlchemy async + session factory |
| `app/health.py` | 11 | فحص صحة الخدمة |
| `app/smoke.py` | 14 | فحص دخاني سريع |
| `app/__init__.py` | — | ملف حزمة |

---

## 2. قاعدة البيانات والـ Migration (A)

| الملف | الوصف |
|--------|--------|
| `database/migrations/001_core_mvp_schema.sql` | Migration رئيسي: إنشاء جداول tenants, organizations, branches, users, roles, documents, approvals, audit_logs — مُطبَّق بنجاح |

---

## 3. سكربتات تشغيلية (A)

| الملف | الوصف |
|--------|--------|
| `scripts/apply_migration.py` | تطبيق الـ migration على PostgreSQL |
| `scripts/seed_owner.py` | إنشاء المستأجر والمستخدم المالك الأولي |
| `scripts/bootstrap_local.py` | تشغيل migration + seed بأمر واحد |
| `scripts/import_check.py` | فحص استيراد كل الوحدات — يثبت أن الكود يتحمّل |
| `scripts/smoke_check.py` | فحص دخاني سريع |
| `scripts/structure_check.py` | فحص وجود الملفات المطلوبة |
| `scripts/build_consolidation_inventory.py` | أداة جرد آمنة: hashes + dedup + domain hints |
| `scripts/bootstrap_sources.sh` | سحب المستودعات المصدرية بـ commit ثابت |
| `scripts/consolidation_validate.sh` | فحص سلامة التجميع: JSON + secrets + mock scan |
| `scripts/__init__.py` | ملف حزمة |

---

## 4. اختبارات (A)

| الملف | الوصف |
|--------|--------|
| `tests/test_build_consolidation_inventory.py` | اختبارات أداة الجرد — 5 اختبارات ناجحة |

---

## 5. بنية تحتية وإعدادات (C)

| الملف | الوصف |
|--------|--------|
| `requirements.txt` | اعتماديات Python مثبتة بإصدارات دقيقة (==) |
| `Dockerfile` | صورة Docker للنشر: python:3.12-slim + uvicorn |
| `docker-compose.yml` | PostgreSQL + API service محلياً |
| `.devcontainer/devcontainer.json` | بيئة تطوير VS Code: Python 3.10 + PostgreSQL client |
| `.gitignore` | قواعد تجاهل Git |
| `.dockerignore` | قواعد تجاهل Docker build |
| `.github/workflows/security-ci.yml` | CI أمني: يعمل على push لفرع hrb-phase3-orchestration |
| `github/workflows/deploy.yml.` | GitOps: نشر تلقائي عند تغيير requests/seeds/constitution |

---

## 6. توثيق معماري وتخطيطي (B) — أفكار مفيدة لم تُنفَّذ بالكامل

| الملف | الوصف |
|--------|--------|
| `docs/ARCHITECTURE.md` | المعمارية المستهدفة: هيكل المجلدات والطبقات والمبادئ |
| `docs/PLATFORMS_GUIDE.md` | دليل المنصات القطاعية: قواعد التفعيل والخدمات المشتركة |
| `docs/CUSTOMER_SERVICE_PORTAL.md` | تصميم بوابة خدمة عميل المستأجر: التدفق والأطراف |
| `docs/REPOSITORY_MIGRATION_PLAN.md` | خطة نقل المستودعين المصدرين إلى الأم |
| `docs/THEORETICAL_INTEGRATION_REVIEW_AR.md` | مراجعة نظرية لدمج المستودعات |
| `docs/MANUS_HANDOFF_AR.md` | أمر التسليم لـ Manus: خطوات التشغيل |
| `docs/migration/GRAB_MASTER_BLUEPRINT_MERGE_STATUS.md` | حالة دمج مستودع المخطط الرئيسي |
| `docs/knowledge/claude/README.md` | فهرس قاعدة المعرفة المنقحة |
| `docs/knowledge/claude/UNIFIED_KNOWLEDGE_BASE.md` | قاعدة المعرفة الموحدة: متطلبات فريدة بعد إزالة التكرار |
| `docs/knowledge/claude/REVIEW_REPORT.md` | تقرير مراجعة الملفات الستة والمستودعين |
| `docs/knowledge/claude/SECURITY_AND_MIGRATION_RISKS.md` | مخاطر الأمن والنقل |
| `docs/knowledge/claude/VERIFICATION_MATRIX.md` | مصفوفة التحقق |
| `docs/knowledge/claude/SOURCE_REGISTER.json` | سجل المصادر بصيغة JSON |
| `docs/governance/source-archive/grab-master-blueprint-/README.source.md` | أرشيف README المستودع المصدري |
| `HRB_AI_OPERATING_CONTEXT.md` | سياق تشغيلي للذكاء الاصطناعي: قواعد وسياسات |
| `ROOMS_AND_PLUGS.md` | خريطة الغرف والفيشات: التجهيز النهائي |
| `README.md` | وصف المستودع والغرض |

---

## 7. حوكمة وسياسات (B)

| الملف | الوصف |
|--------|--------|
| `governance/MASTER_REPOSITORY_POLICY.md` | سياسة المستودع الأم: القرار الحاكم |
| `governance/CONSOLIDATION_LEDGER.md` | سجل التجميع: حالة كل مستودع |
| `governance/SOURCE_REPOSITORY_RETIREMENT_GATE.md` | بوابة إغلاق المستودعات المصدرية |
| `constitution.yaml` | دستور المنصة: المبادئ والمسؤوليات |
| `seeds.yaml` | بذور الغرف: تعريفات أولية للخدمات |

---

## 8. منصات قطاعية (B) — تعريفات JSON

| الملف | الوصف |
|--------|--------|
| `platforms/README.md` | فهرس المنصات القطاعية |
| `platforms/logistics/platform.json` | منصة اللوجستيات والأسطول |
| `platforms/accounting/platform.json` | منصة المحاسبة والمالية |
| `platforms/farm/platform.json` | منصة المزارع |
| `platforms/grocery/platform.json` | منصة البقالات |
| `platforms/maintenance/platform.json` | منصة الصيانة |
| `platforms/monitoring/platform.json` | منصة المراقبة |
| `platforms/office_services/platform.json` | منصة الخدمات المكتبية |
| `platforms/spare_parts/platform.json` | منصة قطع الغيار |
| `platforms/warehouse/platform.json` | منصة المستودعات |

---

## 9. عقود وواجهات (B) — JSON Schema

| الملف | الوصف |
|--------|--------|
| `core/contracts/service_request.schema.json` | مخطط طلب الخدمة الموحد |
| `core/contracts/customer_access_grant.schema.json` | مخطط منح وصول العميل |
| `core/contracts/platform_module_manifest.schema.json` | مخطط بيان وحدة المنصة |

---

## 10. طلبات تطوير (B)

| الملف | الوصف |
|--------|--------|
| `requests/README.md` | طلب REQ-001: تفعيل غرفة الأدلة |

---

## 11. وثائق PDF (B) — مرجعية

| الملف | الوصف |
|--------|--------|
| `BRANCH README.pdf` | وثيقة الفرع |
| `PART1 core schemas.pdf` | مخططات النواة |
| `PART2 engines rooms.pdf` | المحركات والغرف |
| `PART3 sql config.pdf` | SQL والإعدادات |
| `PART4 tests.pdf` | الاختبارات |

---

## 12. ملفات مكررة (D) — تُحذف

| الملف | السبب |
|--------|--------|
| `app/app/schemas.py` | نسخة قديمة (180 سطر) مكررة مع `app/schemas.py` (241 سطر) — الأحدث أشمل |

---

## 13. ملفات وهمية / تجريبية / مؤقتة (E) — تُحذف

| الملف | السبب |
|--------|--------|
| `code-result.py` | محتوى: "تم التنفيذ" فقط — لا كود |
| `main-code.py` | ملف فارغ تماماً |
| `server.js` | نموذج Node.js/Socket.io تجريبي بكلمة مرور placeholder — لا علاقة بالمشروع |
| `index.html` | صفحة HTML تجريبية مرتبطة بـ server.js — لا علاقة بالمشروع |
| `first-output.txt` | محتوى: "تم إنشاء هذا الملف بواسطة الوكيل الذكي بنجاح" — اختبار أتمتة |
| `test.txt` | محتوى: "Hello from Automation" — اختبار أتمتة |
| `x` | ملف فارغ تماماً |
| `ريناد.txt` | ملف فارغ تماماً |
| `ملغي` | نسخة قديمة من config.py — ملغاة صراحةً بالاسم |
| `إضافة وتعديلات واصلاحات بىمجيه` | 1304 سطر — نسخة خام من محادثة Claude تحتوي كود مقترح لم يُنفَّذ (Argon2, Fernet storage) — مجرد سرد أفكار بلا تنفيذ فعلي |
| `تعديل 2` | 1630 سطر — نسخة أخرى مطولة من نفس المحادثة مع إضافات — مكررة مع الملف السابق |
| `database/migrations/خاص فريد` | محتوى: سلسلة عشوائية "KvkmjW396FEJ4fk90A" — لا قيمة |
| `.github/workflows/main.yml` | ليس workflow حقيقي — محتوى نصي تعليمي لتسجيل الدخول |
| `hrb p1.tar` | أرشيف 348KB — نسخة قديمة مضغوطة من المشروع |

---

## 14. ملفات Sprint 1 التوثيقية (B) — سجل تاريخي

| الملف | الوصف |
|--------|--------|
| `SPRINT_1_CHECKLIST.md` | قائمة فحص Sprint 1 |
| `SPRINT_1_STATUS.md` | حالة Sprint 1 |
| `SPRINT_1_CLOSURE_REPORT.md` | تقرير إغلاق Sprint 1 |
| `SPRINT_1_FILE_INDEX.md` | فهرس ملفات Sprint 1 |
| `SPRINT_1_IMPLEMENTATION_SUMMARY.md` | ملخص تنفيذ Sprint 1 |
| `API_ENDPOINTS.md` | توثيق مسارات API |
| `API_EXAMPLES.md` | أمثلة API |
| `BACKEND_STRUCTURE.md` | هيكل الواجهة الخلفية |
| `CLEANUP_PLAN.md` | خطة التنظيف |
| `TEST_PLAN.md` | خطة الاختبار |
| `LOCAL_RUNBOOK.md` | دليل التشغيل المحلي |
| `INTERNAL_MVP_FLOW.md` | التدفق الداخلي الأولي |

---

## 15. ملفات __pycache__ (E) — تُحذف

جميع ملفات `.pyc` داخل `app/__pycache__/` و `scripts/__pycache__/` و `tests/__pycache__/` — ملفات مترجمة مؤقتة لا تُرفع.

---

## ملخص القرارات

| التصنيف | العدد | الإجراء |
|---------|-------|---------|
| A — كود تشغيلي | 28 ملف + 1 migration | يُبقى |
| B — توثيق وأفكار | 38 ملف | يُبقى |
| C — بنية تحتية | 8 ملفات | يُبقى |
| D — مكرر | 1 ملف | يُحذف |
| E — وهمي/مؤقت | 14+ ملف | يُحذف |

---

## قائمة الحذف النهائية

```
app/app/schemas.py
code-result.py
main-code.py
server.js
index.html
first-output.txt
test.txt
x
ريناد.txt
ملغي
إضافة وتعديلات واصلاحات بىمجيه
تعديل 2
database/migrations/خاص فريد
.github/workflows/main.yml
hrb p1.tar
app/__pycache__/
scripts/__pycache__/
tests/__pycache__/
```
