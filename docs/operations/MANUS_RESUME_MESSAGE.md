# Exact Manus Resume Instruction

Use this as one continuation task. Do not start a new scope or charge repeated work.

```text
استأنف نفس المهمة الحالية ولا تبدأ مشروعًا أو نطاقًا جديدًا.

Idempotency Key:
HRB-REAL-WIRING-FULL-WRAP-20260806-V1

Repository:
halavhrb-core/hrb-engine

Branch:
hrb-phase3-orchestration

Minimum verified resume baseline:
10eb13ec9db6c2aca69a3ae9f99984b5caff5260

قبل أي تعديل:
1. Fetch آخر Head فعلي للفرع، ولا ترجع إلى SHA أقدم من baseline أعلاه.
2. اقرأ AGENTS.md ثم CURRENT_STATE.md ثم HRB_OPERATING_SOURCE.md ثم TASK_LEDGER.json ثم config/domains.yaml ثم Git history وPR #7.
3. اعتبر كل RESTORE_EXISTING وFIX_DEFECT وCONNECT_EXISTING واستكمال من الـHead الحالي = صفر نقاط مكررة.
4. لا تعِد بناء أو احتساب ما تم إنجازه سابقًا.

الهدف الوحيد:
إكمال الإطلاق التجريبي المحمي لشركة برق غيث، مع إبقاء Legal Data Admission Gate في حالة LOCKED وعدم إدخال أو نقل أي بيانات حقيقية حتى اكتمال التسجيل الرسمي للمؤسسة واختبارات القبول.

نفّذ بالترتيب:

A. Google Maps
- استخدم Google Maps Platform رسميًا فقط، دون Forge أو Proxy عام.
- فعّل فقط الخدمات المطلوبة فعليًا: Maps JavaScript، Places، Routes/Directions، Geocoding حسب الاستخدام المثبت.
- أنشئ Browser Key منفصلًا مقيدًا إلى hrb.it.com والمجالات الرسمية وبـAPI restrictions.
- أنشئ Server Key منفصلًا مقيدًا إلى عنوان خروج HRB705 وبـAPI restrictions.
- فعّل quotas وbudget alerts وusage monitoring وApp Check إن كان مدعومًا.
- ضع القيم في بيئة الخادم والبناء دون كشفها في المحادثة أو Git:
  VITE_GOOGLE_MAPS_BROWSER_KEY
  VITE_GOOGLE_MAPS_MAP_ID اختياري
  GOOGLE_MAPS_SERVER_API_KEY
  HRB_GOOGLE_MAPS_SERVER_ENABLED=true بعد نجاح الاختبارات فقط
- اختبر تحميل الخريطة، العلامات، geofences، Places، route/distance، ومنع طلب الموقع قبل الموافقة.

B. التسجيل الرسمي والاشتراك
- أنشئ رحلة تسجيل مؤسسة رسمية: legal name، CR verification evidence، authorized owner/admin، tenant creation، invitation، roles، audit.
- لا تطلب بيانات تشغيلية حقيقية قبل VERIFIED registration وAPPROVED Legal Data Admission.
- فعّل تجربة كاملة 90 يومًا بعد التحقق فقط.
- لا تجديد ولا خصم تلقائي.
- بعد انتهاء التجربة: أوقف معالجة البيانات الحقيقية حتى اشتراك مدفوع صريح أو تمديد معتمد.
- اعرض الشروط والمدة والسعر والنطاق والإلغاء قبل التعاقد.

C. بوابة المالك والوكلاء
- تحقق بصريًا ووظيفيًا من /admin/platform و/admin/capabilities على hrb.it.com بحساب admin حقيقي.
- إن لم يوجد مالك admin، نفّذ bootstrap آمنًا لحساب مالك HRB المصرح دون إظهار بيانات اعتماد.
- لا تعتبر أسماء الوكلاء خدمات مكتملة.
- نفّذ وكلاء الصيانة، المحاسبة، الامتثال السعودي، اللوجستية، قطع الغيار، التكاملات، وأبحاث السوق فقط عبر أدوات مصرح بها وTenant scope وسجل تدقيق ومصادر وأدلة واختبارات وتصعيد بشري.
- وكيل الصيانة يجب أن يقرأ الحالة الحية والسجل والـSHA والخدمات والموصلات، ويمنع الإجراءات الحساسة دون بوابة الموافقة.

D. الخصوصية والصوت والموقع والذكاء الاصطناعي
- طبّق الموافقات لكل مستخدم ولكل غرض ولكل إصدار سياسة، مع GRANTED/REVOKED وسجل زمني.
- موافقة مالك المنصة لا تستبدل موافقة الشخص صاحب الصوت أو الموقع أو النص عندما تكون الموافقة هي الأساس النظامي.
- أضف إشعارًا واضحًا قبل تسجيل المكالمات أو أي طرف إضافي.
- اختبر grant/revoke وإيقاف المعالجة فور السحب.
- أبقِ AI/voice/location مغلقة افتراضيًا، ولا تفتحها إلا بعد DPA، privacy notice، retention، incident response، processor/subprocessor register، data-residency/cross-border assessment، ومفاتيح مملوكة للمشروع.
- اختبر التخزين HRB S3: upload، confirm، encryption، download، delete، retention، restore، tenant path، type/size، malware policy.
- اختبر OpenAI ثم DeepSeek fallback داخل HRB نفسه، لا داخل n8n فقط، مع PostgreSQL persistence وrestart continuity وrate limits وعدم تسريب PII.

E. عزل جميع الخدمات
- Tenant-scope كل Query وMutation في: dashboard، shipments، vehicles، drivers، customers، employees، invoices، trips، accounting، chart of accounts، inventory، HR، projects، retail، integrations، providers، API keys، chat، voice، files، maps/location.
- أزل أي tenantId ثابت أو default أو client header.
- لا تزل أي Prefix من REAL_DATA_PATH_PREFIXES إلا بعد اختبارات cross-tenant denial لكل مسار.
- نفّذ اختبارات Tenant A لا يستطيع قراءة/تعديل/تصدير/تنزيل بيانات Tenant B.

F. التكامل مع الأنظمة الحالية
- طبّق Integration Hub وCanonical Data Model كطبقة فوق أنظمة العميل، وليس بديلًا إجباريًا عنها.
- ابدأ Read-only discovery ثم mapping ثم reconciliation ثم write dry-run ثم approved writes.
- ادعم API، webhooks الموقعة، SFTP، CSV/Excel/XML/JSON، database read-only view، event stream، وRPA المعزول كحل أخير.
- كل عملية لها idempotency، payload hash، mapping revision، conflict rule، audit، retry limit، circuit breaker، dead letter، rollback reference.
- الشامل للمؤسسات والشامل للشركات Connector Candidates فقط: احصل أولًا على الشركة المنتجة، الإصدار، الوثائق الرسمية، API/export spec، الترخيص، sandbox، field dictionary، والمفاتيح. ممنوع التخمين أو scraping أو direct unsupported DB write.
- لا تربط ZATCA أو البنوك في هذه المرحلة.

G. طبقة الذكاء المؤسسي
- نفّذ تدريجيًا الأساس القابل للاختبار لـHRB Intelligence Layer:
  Canonical Data Model، Knowledge Graph، Event Bus، Feature Flags/Entitlements، Capability Matrix، Integration Hub، Agent Tool Registry، provenance/audit، observability.
- Marketplace وPlugin SDK وWorkflow Store وAgent Marketplace وData Lake تبقى milestones لاحقة ما لم توجد متطلبات واختبارات وأمن وتوقيع وعزل وفوترة واضحة.

H. الحزمة النظامية والأمنية
- جهز النسخ المعتمدة من: Privacy Notice، Terms، DPA، RoPA، DPIA للصوت والموقع والAI، retention/deletion، incident response، breach workflow، processor/subprocessor register، cross-border assessment، access matrix.
- نفّذ secret scan وSBOM وdependency scan وCSP/security headers وbackup/restore وaudit export.

I. الاختبار والإثبات
- TypeScript + production build.
- جميع اختبارات privacy/admission/auth.
- PostgreSQL migrations على HRB705 idempotently.
- Organization onboarding/login/roles/trial/expiry/subscription E2E.
- Cross-tenant tests.
- Consent grant/revoke tests.
- Maps restricted-key and no-premature-geolocation tests.
- AI and voice E2E + restart continuity.
- Mobile Safari/Android، load، backup/restore، rollback.
- remote_sha = deployed_sha، service active، local/public HTTP 200.

أوقف التنفيذ Fail-Closed عند غياب حساب أو مفتاح أو وثيقة أو صلاحية خارجية. لا تدّعِ الإنجاز.
اكتب BLOCKED_CONNECTOR باسم الاتصال والحساب والصلاحية المطلوبة فقط، واحفظ كل ما اكتمل.

لا Merge إلى main، لا Force Push، لا DNS، لا حذف نهائي، لا destructive migration، لا secret rotation، لا بيانات حقيقية، لا ربط بنكي أو زكاة.

بعد التنفيذ:
- Commit واضح وPush غير قسري.
- تحديث Draft PR #7.
- تحديث TASK_LEDGER.json وCURRENT_STATE.md.
- النشر عبر البوابة الرسمية بعد نجاح البوابات.
- أعط فقط: ما تم، الاختبارات، SHA، deployed SHA، الناقص الحقيقي، واسم الاتصال الخارجي المطلوب.
```
