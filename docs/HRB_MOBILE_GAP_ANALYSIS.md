# تحليل فجوات تطبيق HRB للجوال

يعتمد هذا التحليل على الفحص المحفوظ في `HRB_MOBILE_CURRENT_STATE.md`. عدد شاشات الجوال التشغيلية الحالية: **0 من 20**.

## مصفوفة الشاشات

| # | الشاشة | الحالة | اعتماد Backend |
|---|---|---|---|
| 1 | البداية | مفقودة | Version/Bootstrap/Tenant config مفقود |
| 2 | تسجيل الدخول | مفقودة | Login جزئي؛ OTP/MFA/Sessions مفقودة |
| 3 | اختيار مساحة العمل | مفقودة | Membership/Workspace API مفقود |
| 4 | الرئيسية | مفقودة | Dashboard/KPI API مفقود |
| 5 | مركز الخدمات | مفقودة | Entitlements/Subscriptions API مفقود |
| 6 | إنشاء عملية | مفقودة | نموذج Operation موحد مفقود |
| 7 | العمليات | مفقودة | Operation lifecycle API مفقود |
| 8 | تفاصيل العملية | مفقودة | Timeline/Actions/Comments مفقودة |
| 9 | المهام | مفقودة | Task model/API مفقود |
| 10 | الموافقات | مفقودة | Backend أولي موجود بلا قوائم دورية/RBAC كامل |
| 11 | العملاء والأطراف | مفقودة | Party/Customer/Supplier models مفقودة |
| 12 | المنتجات والخدمات | مفقودة | Catalog/Pricing/Tax models مفقودة |
| 13 | المخزون والمستودعات | مفقودة | Inventory/Stock movement models مفقودة |
| 14 | المالية والمحاسبة | مفقودة | Ledger/Invoice/Payment/Tax models مفقودة |
| 15 | الرسائل والتواصل | مفقودة | Message/Delivery provider models مفقودة |
| 16 | المستندات | مفقودة | Backend جزئي للتخزين والاستخراج |
| 17 | التقارير والتحليلات | مفقودة | Reporting/aggregation APIs مفقودة |
| 18 | التكاملات والمزامنة | مفقودة | Connector/Webhook/Sync models مفقودة |
| 19 | المستخدمون والصلاحيات | مفقودة | Users/Roles جزئي؛ Permission enforcement مفقود |
| 20 | الإعدادات والملف | مفقودة | Profile/Device/Session/Subscription APIs مفقودة |

## فجوات المصادقة والجلسات

- لا Refresh Token ولا تدوير ولا منع إعادة الاستخدام.
- لا Session/Device tables ولا Logout خادمي.
- لا OTP أو MFA فعلي رغم وجود حقل `mfa_enabled`.
- لا استعادة حساب، دعوات، أجهزة موثوقة أو Biometric binding.
- لا API يعيد مساحات العمل المسموح بها للمستخدم.
- طلب Login يتطلب `tenant_id` مسبقًا، وهذا لا يخدم مستخدمًا ينتمي إلى عدة مساحات عمل.
- لا Rate limiting أو lockout أو سجل محاولات دخول مثبت.

## فجوات تعدد المستأجرين والصلاحيات

- لا Membership مستقل يدعم مستخدمًا واحدًا في عدة مستأجرين.
- لا Role-Permission relation.
- لا Entitlements تربط خطة المستأجر بالوحدات المتاحة.
- لا Policy Engine للإجراء والحقل والفرع والموقع والقيمة والوقت.
- Core APIs محصورة في Owner بدل صلاحيات موظفي المستأجر.
- لا Tenant Context موحد مشتق من جلسة ومساحة عمل نشطة.
- لا قيود FK مركبة لجميع العلاقات العابرة للمستأجر.
- لا Row Level Security أو دفاع قاعدة بيانات مكافئ.
- لا اختبارات تكامل PostgreSQL كاملة بين مستأجرين.
- لا عقد لتنظيف Cache/Offline queue عند تبديل المستأجر.

## APIs الناقصة

- App bootstrap/version/config/localization.
- Workspaces/memberships/switch context.
- Session refresh/revoke/devices/MFA/OTP.
- Dashboard/service center/entitlements.
- Operations, stages, drafts, timeline, comments, attachments.
- Tasks and assignments.
- Parties, contacts and verification.
- Catalog, price lists, taxes and offers.
- Inventory, warehouses, bins, batches and stock movements.
- Invoices, payments, ledger, cost centers and reports.
- Notifications and preferences.
- Messages, providers and delivery receipts.
- Integration connections, encrypted credentials, webhooks, retries and event log.
- Sync cursor, mutation idempotency, conflict handling and offline policy.
- Signed uploads/downloads and malware scanning.
- Billing/subscriptions/usage limits.
- Support/privacy/account deletion requests.

## Models الناقصة

الحد الأدنى المتوقع يشمل:

- memberships, workspace_sessions, refresh_tokens, trusted_devices, otp_challenges.
- role_permissions, policy_rules, approval_limits, module_entitlements.
- subscriptions, plans, invoices, payments, tax_profiles, usage_counters.
- operations, operation_steps, operation_events, operation_drafts.
- tasks, task_assignments, comments.
- parties, contacts, party_verifications.
- products, services, price_lists, tax_rates.
- warehouses, bins, inventory_items, stock_movements, batches.
- notifications, notification_preferences, push_devices.
- messages, message_deliveries, provider_identities.
- integrations, encrypted_credentials, webhooks, webhook_deliveries.
- sync_devices, sync_cursors, mutation_receipts, conflict_records.
- file_objects, file_versions, signatures, evidence_chain.
- audit outbox أو آلية ذرية مكافئة.

## فجوات التكامل والتشغيل

- لا Push Notifications (APNs/FCM).
- لا WhatsApp/SMS/Email providers.
- لا Webhook verification/signatures/replay protection.
- لا n8n connector أو عقد أحداث تشغيلي.
- لا Payment gateway أو Accounting connectors.
- لا Maps/GPS/Barcode/QR/Camera/Signature implementation.
- لا Cloud Object Storage.
- لا Retry queue أو Dead Letter Queue.
- لا Observability مركزية أو tracing أو mobile crash reporting.
- لا Backup/restore drills أو RTO/RPO مثبتة.

## فجوات تجربة الجوال

- لا RTL theme أو Design System محمول.
- لا Navigation بخمسة عناصر.
- لا Permission-aware UI.
- لا Empty/Loading/Error/Retry states.
- لا Autosave أو Draft recovery.
- لا Local encrypted database.
- لا Offline operation policy أو sync indicator.
- لا حماية من تكرار العمليات.
- لا Accessibility أو دعم أحجام الشاشات مثبت.
- لا دعم اللغة والتاريخ والأرقام والعملة السعودية داخل تطبيق.

## مخاطر الإطلاق

1. خلط المستأجر إذا اعتُمد `tenant_id` القادم من الواجهة دون جلسة مساحة عمل موثقة.
2. Access Token غير قابل للإبطال فورًا.
3. تخزين ملف محلي غير مناسب للتوسع والحماية والإتاحة.
4. صلاحيات Owner العامة تمنع الاستخدام الطبيعي ولا تمثل RBAC.
5. غياب Idempotency يهدد العمليات المالية والمزامنة.
6. غياب جلسات وأجهزة يجعل تبديل المستخدم أو المستأجر خطرًا على Cache.
7. غياب CI يعني أن الإصلاحات والاختبارات الجديدة غير مثبتة.
8. اختلاف وثائق المستودع: README قديم يقول Backend فقط، بينما سياسة التجميع تجعل المستودع مساحة المنتج الأم؛ يجب توحيد الوثائق قبل نقل Runtime.

## متطلبات الإطلاق الإنتاجي

- إنجاز المراحل الأمنية وقاعدة البيانات قبل ربط الشاشات الحساسة.
- نجاح اختبارات Unit/Integration/E2E وعزل مستأجرين فعليين.
- CI إلزامي مع lint/type/check/tests/build.
- Android release build موقّع وiOS archive على macOS.
- Privacy manifests، سياسات الخصوصية، أذونات الكاميرا والموقع والإشعارات.
- Secrets خارج الكود، وتدوير واختبار إبطالها.
- Backend readiness، migrations قابلة للرجوع، backup/restore.
- مراقبة الأعطال والأداء والمزامنة.
- مراجعة أمنية واختبار اختراق قبل استقبال بيانات حقيقية.
- عدم تفعيل ZATCA أو الجهات الحكومية أو الدفع قبل قرار المالك والاعتماد النظامي.
