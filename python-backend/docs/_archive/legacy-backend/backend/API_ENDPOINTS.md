API_ENDPOINTS.md

مسارات API الأساسية = Core API Endpoints

1. Purpose = الغرض

توثيق مسارات API الحالية للـ MVP الداخلي فقط.

لا إنتاج.
لا بيانات حقيقية.
لا تكامل خارجي.

2. Health = فحص الصحة

GET /health

3. Smoke Test = فحص سريع

GET /smoke

4. Authentication = المصادقة

POST /api/v1/auth/login

5. Tenants = المستأجرون

POST /api/v1/tenants
GET /api/v1/tenants

6. Organizations = المنظمات

POST /api/v1/organizations
GET /api/v1/tenants/{tenant_id}/organizations

7. Branches = الفروع

POST /api/v1/branches
GET /api/v1/tenants/{tenant_id}/branches

8. Users = المستخدمون

POST /api/v1/users
GET /api/v1/tenants/{tenant_id}/users

9. Roles = الأدوار

POST /api/v1/roles
GET /api/v1/tenants/{tenant_id}/roles

10. Permissions = الصلاحيات

POST /api/v1/permissions
GET /api/v1/tenants/{tenant_id}/permissions

11. Documents = المستندات

POST /api/v1/documents
GET /api/v1/tenants/{tenant_id}/documents
POST /api/v1/documents/upload
POST /api/v1/documents/{document_id}/extract

12. Document Extractions = استخراج المستندات

POST /api/v1/document-extractions

13. Review Cases = حالات المراجعة

POST /api/v1/review-cases
GET /api/v1/tenants/{tenant_id}/review-cases

14. Audit Logs = سجلات التدقيق

POST /api/v1/audit-logs

15. Approvals = الموافقات

POST /api/v1/approvals
POST /api/v1/approvals/decision
GET /api/v1/tenants/{tenant_id}/approvals

16. Current Rules = القواعد الحالية

- داخلي فقط.
- لا OCR الآن.
- لا AI نهائي الآن.
- لا ZATCA الآن.
- لا دفع الآن.
- لا GPS الآن.
- لا كاميرات الآن.
- لا بث حي الآن.
- لا بيانات حقيقية الآن.
- أي قرار حساس يحتاج اعتماد بشري.

17. End = انتهى

انتهى.
