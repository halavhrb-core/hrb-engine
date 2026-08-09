SPRINT_1_STATUS.md

حالة Sprint 1 = Sprint 1 Status

1. Current Status = الحالة الحالية

"Sprint 1" = السباق الأول

الحالة:

"in_progress" = قيد التنفيذ

المستودع:

"hrb-backend" = مستودع الواجهة الخلفية

2. Completed = ما تم إنجازه

تم إنشاء أساس Backend داخلي يشمل:

1. "FastAPI" = إطار الواجهة الخلفية.
2. "PostgreSQL" = قاعدة البيانات.
3. "Dockerfile" = ملف بناء التطبيق.
4. "docker-compose.yml" = تشغيل PostgreSQL و API محلياً.
5. "database/migrations/001_core_mvp_schema.sql" = أول مخطط قاعدة بيانات.
6. "app/models.py" = نماذج قاعدة البيانات.
7. "app/schemas.py" = مخططات الإدخال والإخراج.
8. "app/crud.py" = عمليات القراءة والكتابة.
9. "app/routers.py" = مسارات API.
10. "app/auth.py" = المصادقة.
11. "app/security.py" = التشفير والتوكن.
12. "app/guards.py" = حماية المصادقة والمستأجر.
13. "app/tenant_security.py" = منع خلط المستأجرين.
14. "app/audit.py" = سجل التدقيق.
15. "app/rbac.py" = الصلاحيات.
16. "app/risk.py" = المخاطر.
17. "app/services.py" = خدمات المستندات.
18. "app/storage.py" = حفظ الملفات محلياً.
19. "app/document_reader.py" = تصنيف المستندات.
20. "app/intake.py" = قرار إدخال المستندات.
21. "app/document_workflow.py" = تدفق رفع المستندات.
22. "app/extraction.py" = استخراج مبدئي بدون OCR أو AI.
23. "app/extraction_workflow.py" = تدفق استخراج المستندات.
24. "app/approval_workflow.py" = اعتماد ورفض الموافقات.
25. "scripts" = سكربتات التشغيل والفحص.
26. "LOCAL_RUNBOOK.md" = دليل التشغيل المحلي.
27. "API_ENDPOINTS.md" = توثيق مسارات API.
28. "SPRINT_1_CHECKLIST.md" = قائمة فحص Sprint 1.
29. "TEST_PLAN.md" = خطة الاختبار.

3. Current API = مسارات API الحالية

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

4. Not Activated = غير مفعل

لم يتم تفعيل:

1. "Production" = تشغيل إنتاج.
2. "Payment" = دفع.
3. "ZATCA" = زاتكا.
4. "Banking" = بنوك.
5. "Insurance" = تأمين.
6. "GPS" = تتبع حي.
7. "Cameras" = كاميرات.
8. "Live Streaming" = بث حي.
9. "AR" = واقع معزز.
10. "External Integrations" = تكاملات خارجية.
11. "Final AI Decision" = قرار نهائي للذكاء الاصطناعي.

5. Pending Cleanup = تنظيف مؤجل

يجب تنظيف المسارات الخاطئة لاحقاً إذا بقيت موجودة:

1. "__init__.py" في جذر المستودع.
2. "config.py" في جذر المستودع.
3. "app/app".
4. أي ملفات زائدة مثل "ملفي" أو "ملفي2".

6. Closure Conditions = شروط الإغلاق

لا يغلق Sprint 1 إلا بعد:

1. فحص هيكل المستودع.
2. فحص استيراد ملفات التطبيق.
3. فحص تشغيل "/health".
4. فحص تشغيل "/smoke".
5. تطبيق Migration محلياً.
6. إنشاء المالك الأولي.
7. اختبار تسجيل الدخول.
8. اختبار رفع مستند.
9. اختبار استخراج مستند أولي.
10. اختبار قرار الموافقة.
11. تنظيف الملفات الخاطئة.
12. عدم وجود أسرار داخل GitHub.
13. عدم استخدام بيانات حقيقية.

7. Current Decision = القرار الحالي

نستمر داخل القسم 3 فقط.

لا ننتقل إلى القسم 4.

لا نفتح Frontend الآن.

لا نستخدم بيانات حقيقية الآن.

8. End = انتهى

انتهى.
