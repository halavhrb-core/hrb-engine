# خطة تنفيذ تطبيق HRB للجوال

## قواعد ثابتة

- التطبيق اسمه HRB، ولا يحمل اسم مستأجر.
- التنفيذ داخل المستودع الأم نفسه، ولا Backend أو قاعدة حقيقة ثانية.
- التقنية المستهدفة: Flutter وفق التقنية المعلنة في `README.md`، تحت `mobile/`.
- FastAPI/PostgreSQL/UUID هو Backend ومصدر الحقيقة.
- لا Mock Data خارج الاختبارات المعزولة.
- لا سر داخل التطبيق أو المستودع.
- لا تنتقل مرحلة حساسة إلى التالية قبل بوابة قبول واختبارات.
- لا تشغيل Workflow أو نشر أو تكامل حكومي/مالي دون موافقة المالك.

## المرحلة 1: الأساس الأمني وتعدد المستأجرين

### Backend

- إضافة Membership للمستخدم متعدد المساحات.
- إضافة Session وRefresh Token hash وDevice وToken family.
- تدوير Refresh Token، كشف إعادة الاستخدام، إبطال الجلسة و`jti`.
- إضافة RolePermission وPolicyRule وApprovalLimit وModuleEntitlement.
- اشتقاق Tenant Context من الجلسة ومساحة العمل النشطة، وعدم الثقة بقيمة حرة من العميل.
- قيود PostgreSQL مركبة للعلاقات الحساسة.
- Idempotency keys للكتابات.
- Rate limiting، حماية تسجيل الدخول، Audit outbox ذري.
- نقل الملفات إلى Object Storage بعزل ومفاتيح غير قابلة للتخمين وروابط موقعة.
- حدود رفع، فحص نوع الملف والمحتوى، hash، وفحص ضار.

### بوابة القبول

- اختبارات PostgreSQL فعلية لمستأجرين.
- إبطال الجلسة يمنع الطلب التالي.
- تبديل مساحة العمل لا يسمح بقراءة Cache أو API للمساحة السابقة.
- رفض كل علاقة عابرة للمستأجر على مستوى التطبيق والقاعدة.

## المرحلة 2: هيكل تطبيق الجوال

- إنشاء `mobile/` كتطبيق Flutter باسم HRB.
- إعداد flavors: development/staging/production بلا أسرار.
- هيكل Feature-first: core, auth, workspace, home, services, operations, tasks, approvals, documents, settings.
- Design tokens وهوية HRB العامة وRTL أولًا.
- Routing محمي، Dependency injection، API client، typed errors.
- Secure storage للرموز، local encrypted storage للمسودات المسموحة.
- إعداد Android applicationId وiOS bundle identifier المملوكين للمنصة.
- إضافة اختبارات تمنع أسماء مستأجرين أو مفاتيح أو Mock production.

### بوابة القبول

- Flutter analyze/test ناجح.
- التطبيق يقلع إلى Bootstrap حقيقي بلا بيانات ثابتة.
- لا يحتوي Bundle على Secret أو بيانات مستأجر.

## المرحلة 3: المصادقة والجلسات

- شاشة البداية وفحص الإصدار والاتصال.
- Login بالبريد/الجوال حسب قدرات Backend الفعلية.
- OTP/MFA واستعادة الحساب.
- Refresh آمن واستعادة الجلسة.
- Biometric unlock محلي لا يستبدل تحقق الخادم.
- Trusted devices والجلسات النشطة وتسجيل الخروج من جهاز/الكل.
- اختيار مساحة العمل وتبديلها.
- مسح Cache وState وOffline queue عند تبديل المستخدم/المستأجر.

### بوابة القبول

- اختبارات Login/Refresh/Logout/Revocation/Switch tenant.
- لا يظهر محتوى قبل اكتمال Tenant Bootstrap وPermission snapshot.

## المرحلة 4: التنقل الرئيسي

شريط سفلي بخمسة عناصر فقط:

1. الرئيسية.
2. العمليات.
3. إجراء سريع.
4. المهام.
5. المزيد.

- مركز الخدمات داخل الرئيسية/المزيد حسب Entitlements.
- Route guard لكل شاشة وإجراء.
- لا يظهر زر غير مسموح، مع فرض Backend مستقل.

## المرحلة 5: الشاشات الأساسية

الدفعة A:
- البداية، الدخول، اختيار المساحة، الرئيسية، مركز الخدمات.
- العمليات، تفاصيل العملية، المهام، الموافقات.
- الإعدادات والملف والجلسات.

الدفعة B:
- العملاء والأطراف.
- المنتجات والخدمات.
- المستندات.
- المستخدمون والصلاحيات.
- التقارير التنفيذية.

الدفعة C:
- المخزون والمستودعات.
- المالية والمحاسبة.
- الرسائل.
- التكاملات والمزامنة.

كل شاشة تدعم Loading/Empty/Error/Retry، الصلاحيات، RTL، وإمكانية الوصول.

## المرحلة 6: العمليات والمعاملات

- Operation aggregate عام قابل للتخصص حسب الوحدة.
- مراحل: إنشاء، إدخال، تحقق، تسعير/اعتماد، تنفيذ، متابعة، تسليم، تحصيل/إقفال، أرشفة.
- Autosave ومسودات وإصدارات.
- Timeline وسجل تغييرات وموافقات وتعليقات.
- ملفات وصور وكاميرا وتوقيع وBarcode/QR وموقع وصوت عند السماح.
- State machine في Backend؛ الواجهة لا تختلق نجاحًا.
- العمليات المالية والحساسة Online-only مع تأكيد نهائي.

## المرحلة 7: المزامنة والاتصال الضعيف

- قاعدة محلية مشفرة ومقسمة حسب user + tenant.
- Sync cursor وOutbox محلي.
- Idempotency key لكل mutation.
- حالات Pending/Syncing/Synced/Failed/Conflict.
- سياسة تعارض صريحة حسب نوع البيانات.
- علامة بيانات قديمة عند عرض Cache.
- Backoff وإعادة محاولة محدودة.
- منع العمليات المالية أو الاعتمادات الحساسة Offline.
- مسح كامل وآمن عند Logout/Switch tenant.

## المرحلة 8: الإشعارات والتكاملات

- APNs وFCM عبر Backend، مع Push token مرتبط بالمستخدم والجهاز والمستأجر.
- Notification preferences ومركز إشعارات.
- WhatsApp/SMS/Email عبر موفر خادمي فقط.
- Webhooks موقعة مع timestamp وnonce ومنع replay.
- n8n عبر عقد أحداث وحساب خدمة محدود، وليس أسرارًا داخل الجوال.
- Integrations UI يعرض الحالة وآخر مزامنة وأخطاء منقحة فقط.
- Sender identity mapping وdeduplication وstep-up verification للرسائل الواردة الحساسة.

## المرحلة 9: الاختبارات

- Backend: unit, integration PostgreSQL, migrations, tenant isolation, auth/session/RBAC, idempotency.
- Mobile: unit, widget, golden RTL, integration, offline/sync, permission matrix.
- Contract tests بين Flutter وOpenAPI.
- E2E لأهم الرحلات.
- Secret scanning وdependency scanning وSAST.
- Performance وmemory وlarge files وslow network.
- Accessibility واختبارات أجهزة صغيرة وكبيرة.
- اختبار استعادة النسخ الاحتياطي.

## المرحلة 10: تجهيز iOS وAndroid

### Android

- Release signing خارج المستودع.
- App Bundle، ProGuard/R8، Network Security Config.
- Play Integrity عند الحاجة.
- Data safety وPrivacy policy.
- Internal testing ثم closed testing.

### iOS

- بناء وأرشفة على macOS فقط.
- Signing/Provisioning عبر Secret Store.
- Keychain، ATS، Privacy Manifest، purpose strings.
- TestFlight ثم مراجعة App Store.

### بوابة الإصدار

- Backend migrations وrollback مجربان.
- جميع checks خضراء.
- لا أسرار ولا Mock production.
- تقارير SBOM والتبعيات.
- مراقبة Crash/Performance.
- خطة Incident/rollback.
- موافقة المالك على النشر.

## ترتيب التنفيذ الفعلي التالي

1. تثبيت CI بعد موافقة المالك.
2. تنفيذ Session/Membership/RolePermission وقيود المستأجر في Backend.
3. إنشاء هيكل Flutter تحت `mobile/`.
4. ربط Bootstrap/Login/Workspace فقط.
5. إثبات Android debug build؛ وإثبات iOS عند توفر macOS.
6. توسيع الشاشات على دفعات بعد نجاح الأساس.

## تعريف الاكتمال

لا تُعد الشاشة مكتملة لمجرد ظهورها. تكتمل فقط إذا:

- تستخدم API حقيقيًا.
- تطبق Tenant Context.
- تطبق الصلاحية في الواجهة والخادم.
- تعالج التحميل والفشل والفراغ وإعادة المحاولة.
- لديها اختبارات.
- لا تحتوي Mock أو Secret.
- اجتازت Build/Check على المنصات المستهدفة.
