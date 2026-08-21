# Canonical External Agent Resume Instruction — Manus / Claude

Use this single continuation instruction. Do not create a parallel implementation, branch, tenant, deployment path, or duplicate task ledger.

```text
استأنف نفس مهمة إغلاق HRB الحالية من آخر HEAD فعلي للفرع الرسمي فقط.

Repository:
halavhrb-core/hrb-engine

Branch:
hrb-phase3-orchestration

قبل أي تعديل:
1. Fetch آخر HEAD للفرع ولا تعتمد SHA محفوظًا في هذه الوثيقة.
2. اقرأ AGENTS.md وCURRENT_STATE.md وHRB_OPERATING_SOURCE.md وTASK_LEDGER.json وPR #7 ثم افحص Git history الحديث.
3. ابحث عن تنفيذ موجود قبل إنشاء Route/Component/API/Agent/Workflow/Migration/Permission جديد. أصلح أو وحّد الموجود أولًا.
4. لا تستخدم main، لا Force Push، لا تنشئ مستودعًا أو فرع تجميع بديلًا.

الهدف الكنسي الحالي:
إغلاق منصة HRB كمنصة SaaS متعددة المستأجرين مع فصل صريح بين مالك HRB، مدير المستأجر، مستخدم المستأجر، المتفرج/المراجع، والمستفيد الخارجي؛ ثم إثبات الجاهزية قبل أي بيانات عميل حقيقية أو نقل خادم نهائي.

تصحيح إلزامي — برق غيث:
- شركة برق غيث اللوجستية ليست مستأجرًا فعليًا ولا اشتراكًا مفعّلًا في هذه المرحلة.
- لا تجعل BURQ أو burq-ghaith أو أي alias مستأجرًا افتراضيًا لمالك HRB.
- لا تمنح logistics أو monitoring أو أي حزمة بسبب اسم/كود العميل وحده.
- حساب مالك HRB هو Control Plane عالمي فقط؛ تحديث / أو /dashboard يجب أن ينتهي في /admin/platform ولا يقرأ Dashboard عميل.
- مالك HRB لا يدخل مسارات tenant operational بكتابة الرابط مباشرة. أي إدارة لحزمة عميل من المالك تتطلب tenantId مختارًا صراحة في إجراء platform-owner مخصص.
- يمكن الاحتفاظ ببرق غيث كـProspect/Customer في CRM إذا وجدت علاقة تجارية مشروعة، لكن لا Tenant Provisioning ولا Tenant Membership ولا Enabled Packages ولا Real Operational Data قبل الاشتراك والتسجيل الرسمي.
- أي tenant row قديم خاص ببرق غيث يُعامل كأثر تهيئة مبكر: لا تحذفه بلا جرد. جهّز تعطيله/فصله transactionally مع audit وrollback بعد نشر كود الفصل واجتياز الاختبارات.

بوابات P0 التي يجب إغلاقها الآن:
A. Identity / Session / Route Boundary
- server-issued isPlatformOwner هو المصدر الوحيد لهوية مالك المنصة؛ role=admin وحده لا يكفي.
- Platform Owner يرى فقط control-plane navigation/routes.
- Tenant Admin يرى إدارة مؤسسته فقط.
- Tenant User حسب الحزم والصلاحيات.
- Viewer/Reviewer قراءة فقط.
- External Customer عبر account-to-customer relationship فقط.
- اختبر typed URL, bookmark, refresh, stale session, direct identifier tampering, cross-tenant access.

B. Tenant provisioning lifecycle
- Prospect/CRM != Tenant.
- لا ينشأ Tenant إلا بعد Approved Subscription/Contract + verified organization identity + authorized owner/admin.
- lifecycle المقترح: PROSPECT -> CONTRACT_APPROVED -> TENANT_PROVISIONED -> OWNER_LINKED -> PACKAGES_CONFIGURED -> ADMISSION_APPROVED -> LIVE.
- لا تجعل default tenant alias لعميل حقيقي.

C. Tests before production
- pnpm check.
- full pnpm test.
- pnpm build.
- focused owner/tenant navigation and route-boundary tests.
- PostgreSQL disposable restored-copy tenant isolation tests.
- migrations sequentially through latest canonical migration including 0035_external_customer_access.sql and anything newer actually present.
- shipment/customer/service isolation, external-customer isolation, admission gate, audit, backup/restore and rollback evidence.

D. Canonical deploy
- deploy only via the canonical safe deployment path after all pre-production gates pass.
- require REMOTE_SHA = RELEASE_SHA = LIVE_SHA, service active, local HTTP healthy, public hrb.it.com healthy.
- automatic application rollback on post-switch health/SHA mismatch; no destructive DB rollback.
- never report deployed/verified without runtime evidence.

E. Integrations
- Keep GPS, insurance, ZATCA, TGA, banking, Microsoft, Google Maps, Meta, STC/SMS, mail/S3 and other external connectors fail-closed until their exact official credentials/contract/authorization are available and verified.
- Never set ACTIVE because a button was clicked or a config field exists.
- If a secret/OAuth/mTLS/IP allowlist/certificate is required, output BLOCKED_CONNECTOR with only provider, required artifact, and where it must be entered securely. Never request secret values in chat or commit them.

F. Accounting / operational completion
- Keep /accounting canonical; do not create a fourth accounting implementation.
- Reuse/unify existing accounting routes, APIs, schema and advanced financial-system foundations.
- Close only evidence-backed gaps: CoA management, journal lifecycle/reversal, periods/close, GL/trial balance, AR/AP, invoices/payments, banks/reconciliation, cost centers, fixed assets, tax/zakat gates, inventory costing, statements, evidence/audit package.
- Do not claim complete because a page or table merely exists.

G. Real data and server replacement
- DO NOT enter or migrate real customer operational data during this closure phase.
- DO NOT replace/cut over the production server automatically.
- First prove: tenant isolation, admission gate, backup AND restore, rollback, migration rehearsal, capacity, observability, security scan, live parity, connector authorization, owner/customer onboarding E2E.
- When all are PASS, prepare one cutover package: source server inventory, target architecture, immutable backup, restore rehearsal, DNS/traffic plan, maintenance window, rollback trigger, checksum/parity plan, post-cutover acceptance. Stop for final human approval before destructive/cutover actions or real-data transfer.

H. Continuous closure behavior
- At every continuation, fetch the newest canonical HEAD, reconcile concurrent legitimate work, and continue from there.
- Close ready items, fix proven gaps, do not reopen completed work without regression evidence.
- Record SHA, tests, migrations, deployment/live SHA, blockers, and the next highest-priority unfinished gate.
- If another agent already fixed an item, verify and reuse it; never overwrite concurrent work from a stale blob SHA.

No fake data to manufacture PASS. No production customer data. No secret disclosure. No DNS change, main merge, destructive migration, tenant deletion, server cutover, or government/financial production activation without the corresponding final gate and human authorization.

Return only:
CURRENT_SHA=<sha>
LIVE_SHA=<sha|UNVERIFIED>
CLOSED=<concise>
TESTS=<concise evidence>
DEPLOY=<PASS|BLOCKED|NOT_RUN + evidence>
BLOCKER=<one concrete blocker or NONE>
NEXT=<single highest-priority action>
```
