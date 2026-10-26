# استئناف W02 — إثبات حد النجاح/الفشل في GitHub Actions (22 أكتوبر 2026)

أمر التنفيذ: مقارنة آخر تشغيل ناجح للمسار الكنسي بأول `startup_failure` بعده، وفحص جميع ملفات workflow عند الرأسين لتحديد هل عطل البدء سببه تعديل مصدر.

المدخلات: التشغيل الناجح `38595258397` عند `d31893e7eb7f3c1a280ddf70624c7c3f87a9d795`، والتشغيل الفاشل الأول `38696455770` عند الابن المباشر `45ee012f2a72e1fb812c8510c838daa679987820`.

معيار القبول: تحديد تعديل مصدر يفسر العطل، أو إثبات أن تعريفات Actions لم تتغير عند حد الانتقال وتحديد المراجعة الإدارية المطلوبة.

نتيجة المحاولة: التشغيل الأخير الناجح أنشأ خمس وظائف ناجحة شملت فحص تعريفات workflows، الجودة مع PostgreSQL الاصطناعي وTypeScript والاختبارات والبناء، SBOM والتدقيق، هوية المنصة وعقد PostgreSQL. الالتزام التالي مباشرة غيّر ملفًا واحدًا فقط هو `docs/operations/locks/hrb-hourly-orchestrator.json`. جميع ملفات `.github/workflows` الثلاثة عشر كانت متطابقة بالاسم وblob SHA والحجم بين الرأس الناجح والفاشل. التشغيل الأول الفاشل أنشأ صفر وظائف وصفر check-runs، ومجموعتا الفحص غير قابلتين لإعادة الطلب.

الاستنتاج المثبت: لم يدخل تعديل workflow عند حد النجاح/الفشل، ولم يفشل PostgreSQL أو التطبيق أو البناء لأن أي وظيفة لم تبدأ. الفئة المتبقية هي سياسة Actions أو الفوترة/الاستخدام أو الخدمة أو تحكم آخر سابق للوظائف على مستوى المستودع/المؤسسة. السبب الإداري الدقيق غير مكشوف للموصل.

الحاجز والخطوة التالية: يحتاج مالك بصلاحية إدارة Actions إلى فحص التشغيل `38696455770` وإعدادات المستودع/المؤسسة والفوترة/الاستخدام. بعد استعادة إنشاء الوظائف، يعاد تشغيل الرأس المتحقق وتُطلب إيصالات القبول الخمسة على SHA واحد قبل قبول الصنف أو حركة المخزون.

الإيصال: `docs/operations/evidence/HRB_W02_ACTIONS_SUCCESS_FAILURE_BOUNDARY_20261022.json`، blob `fb2e57d324e7f6a6b0bd3bcef9b2cbba6fa4535c`. لا نشر أو دمج أو بيانات عميل أو تغيير تبعيات أو إنتاج.

# استئناف W02 — عطل بدء GitHub Actions قبل إنشاء الوظائف (22 أكتوبر 2026)

أمر التنفيذ: فحص أول تشغيل GitHub Actions مرتبط بالرأس النهائي `d67c3c1ab0b7615526933446c0e69f4c8ed0c26f` وتحديد هل نُفذت بوابة PostgreSQL/التسجيل أم لا.

المدخلات: run `39697627364`، مجموعة فحص GitHub Actions `107586343814`، ومسار CI `.github/workflows/hrb-canonical-ci.yml` عند blob `355c8b50b365b64b11dda705812b92ce7fa8875f`.

معيار القبول: إنشاء وظائف فعلية وتشغيل التثبيت المجمد وPostgreSQL الاصطناعي وعقود الإعداد/الجلسة وTypeScript واختبارات التطبيق والبناء والتحقق من الإيصالات على SHA واحد.

نتيجة المحاولة: التشغيل مرتبط بالرأس الصحيح وحدث `push`، لكنه انتهى `startup_failure` بمسار `BuildFailed` قبل إنشاء أي وظيفة: jobs=0 وcheck-runs=0، ومجموعة الفحص غير قابلة لإعادة الطلب. لذلك لم ينفذ PostgreSQL أو TypeScript أو اختبارات التطبيق أو البناء أو التحقق من الإيصالات. نجاح 74/74 السابق وتحليل YAML العام يبقيان دليل مصدر فقط ولا يثبتان قبول GitHub runtime. مجموعة Cursor الأخرى ما زالت `queued` بلا check-run أو إيصال تسليم؛ ليست مهمة Cursor منفذة.

الحاجز: الموصل لا يملك وصول إدارة Actions لقراءة سياسة المستودع/المؤسسة أو الفوترة/الاستخدام، ولا يوجد سجل وظيفة لأن الوظائف لم تبدأ. السبب الدقيق غير متاح. الاستدلال الأقوى—وليس حقيقة مثبتة—هو حاجز سابق للوظائف في سياسة Actions أو الفوترة/الاستخدام أو الخدمة، لا فشل PostgreSQL أو التطبيق.

الخطوة التالية: يراجع المالك إعدادات Actions وسياسة المؤسسة والفوترة/الاستخدام وصفحة التشغيل `39697627364`، ثم يعيد تشغيل الرأس نفسه أو الرأس التالي المتحقق بعد استعادة إنشاء الوظائف. لا قبول للصنف ولا حركة مخزون حتى ظهور إيصال الاستئناف المتحقق وأربعة إيصالات بناء على SHA واحد.

الإيصال: `docs/operations/evidence/HRB_W02_GITHUB_ACTIONS_STARTUP_FAILURE_20261022.json`، blob `d743afb9da3e00453ee5cf8d75872b90f4815db0`. لا نشر أو دمج أو بيانات عميل أو تغيير تبعيات أو إنتاج.

# استئناف W02 — سلامة إيصال قبول التسجيل (22 أكتوبر 2026)

أمر التنفيذ: منع اعتبار إيصال قبول التسجيل صالحاً إذا تغير SHA أو ترتيب البوابات أو أوامرها، إذا سُجلت مرحلة بعد الفشل، أو إذا أضيف ادعاء قبول/نشر/بيانات عميل بلا دليل.

المدخلات: رأس PR79 السابق `01e649663ca9f12af41f52f238ea93aeab412185`، المشغّل `scripts/run-onboarding-acceptance.mjs`، تعريف CI القائم، وإيصال `artifacts/onboarding-acceptance-result.json`.

معيار القبول: مدقق مستقل يعمل بعد المحاولة حتى عند الفشل؛ يطابق SHA والبنية والترتيب وحالات PASS/FAIL/NOT_RUN؛ يمنع حقول مخرجات الأوامر وادعاءات النجاح؛ ويتأكد أن رفع الإيصال مستقل عن مجرد ذكر مساره في أمر المدقق.

نتيجة المحاولة: أضيف المدقق واختباراته وربط `if: always()` وتصديره مع مرشحي المصدر. نجحت 74/74 حالة دقيقة، ومدقق تعريف workflow 1/1 ومدقق عقد CI، مع 10 فحوص بناء نحوي MJS. كشف فحص وسيط 36/37 أن ذكر مسار الإيصال داخل أمر المدقق قد يخفي حذفه من قائمة الرفع؛ عولج بطلب ظهور رفع مستقل ثم نجحت المجموعة الكاملة. رأس الكود `ea0201f3669100f1eae5171ee779a89f21cc2526`.

الحاجز: لا تشغيل Actions ولا commit status لهذا الرأس؛ لذلك لم ينفذ تثبيت مجمد أو PostgreSQL أو TypeScript أو اختبار التطبيق أو البناء أو المتصفح/الكاميرا. هذا ليس قبولاً للصنف ولا نشرًا.

الخطوة التالية: فحص أول تشغيل Actions على الرأس النهائي، ورفض القبول ما لم يوجد إيصال قابل للتحقق وأربعة إيصالات بناء على SHA واحد. تبقى حركة المخزون محظورة حتى مراجعة المالك وقبول بوابة الصنف.

# أوامر التطوير الساعية لـ HRB — 21 أكتوبر 2026

مرجع الطلب: `HRB-HOURLY-WORKORDERS-20261021`. هذه أوامر تنفيذ وتجارب قبول، وليست تقرير اكتمال المنتجات.
الاستئناف: `HRB-PHASE1-ONBOARDING-EXTRACTION-20261018` و`HRB-CONTENT-PIPELINE-20261013` والمهام الأصلية ذات الصلة. لا تنشئ سجلاً تنفيذياً موازياً.

## ما تحقق في هذه الدورة

- نجحت قراءة GitHub وn8n. حُدثت المهمة الساعية القائمة `6a99d199880081919e026278482b8139` وأُبقيت مفعلة كل ساعة بتوقيت الرياض. آخر تحديث مؤكد: 2026-10-21T10:16:50.279908+00:00.
- مصدر التسجيل الجاري PR #79، الفرع `audit/phase1-prefill-idempotency-20261018`، الرأس المفحوص `47e5133249e97518576cba4aa8ae3f5e70f479f6`، ويرتكز على PR #78 القائم. لا إنشاء فرع جديد ولا دمج.
- تدفق Cursor/Slack `RTXlzHXVsF0kmdxt` منشور بإصدار `7037327f-9140-4b0e-ab51-ddc6938e56f1` لكنه بلا trigger حي. الوصف الداخلي القديم «unpublished» متأخر عن metadata؛ لا تعتبر نشره اتصالاً.
- Slack غير مربوط في جرد الاعتمادات الحالي. Cursor غير متحقق؛ الاعتماد العام Bearer غير معلوم الغرض ولا يجوز إرساله إلى Cursor.
- عقد حفظ/حجز/استئناف المهام والردود الدائمة غير مربوطة، وطلبا Cursor المسموحان في الكود الحالي للقراءة والمراجعة فقط. التغيير إلى تطوير فعلي يحتاج تنفيذ العقد واختبارها؛ توصيل مفتاح وحده غير كاف.
- لا أجهزة Desktop Commander متصلة. عائق صلاحية منفذ SSH السابق دليل تاريخي؛ لم يجر تجاوزه.
- أُعيدت قراءة run 39308822284 على كود 06ecdb94؛ حالته startup_failure. لا يوجد قبول PostgreSQL جديد ولا اختبار تطبيق أو جهاز أو نشر في هذه الدورة.

## أمر الدورة الموحد

> اقرأ AGENTS ثم CURRENT_STATE ثم HRB_OPERATING_SOURCE ثم TASK_LEDGER وconfig/domains.yaml وأحدث أدلة المهمة. تحقق من المستودع والفرع وHEAD ومن وجود عامل نشط وتعديلات قائمة. اختر أول أمر جاهز من هذه الحزمة، وأعد استخدام المكتبات والمسارات الموجودة. نفذ ما يمكن إكماله بأمان ضمن الدورة، وافحص السلوك الذي تغير، ثم احفظ النتيجة والخطوة التالية. لا تعدّل مصدر عامل آخر، ولا تدع نجاحاً من مجرد حفظ أمر أو أخضر n8n. إذا تعطل منفذ، أنجز العمل المستقل عنه دون تجاوز الصلاحيات.

كل محاولة تحمل: task_id، work_order_id، base_sha، attempt_id، المدخلات، النتيجة المتوقعة، النتيجة الفعلية، artifact/commit، الاختبار وحالته، الحاجز، next_action.
اجعل تسجيل الحدث ومنع التكرار وحجز العامل معاملات دائمة في المسار المعتمد. البحث ثم الإدراج ليس قفلاً ذرياً. لا تنشئ قاعدة بيانات تشغيلية جديدة.
احفظ نقطة استئناف عند انتهاء الدورة؛ 15 ساعة نافذة تخطيط أولى وليست موعد توقف أو ضمان إنجاز.

## W01 — استئناف دورة التطوير ومنع التعارض

المهمة الأصلية: `HRB-EVOLUTION-20261018-11`؛ الأولوية: 0.

اقرأ أحدث سجل وHEAD وحالة العامل. استأنف المهمة القائمة. احفظ task_id/base_sha/attempt/result/next_action. جهز أوامر Cursor على المصدر الحالي؛ لا تعتبر تسجيل الأمر تسليماً إلى Cursor.

معيار القبول:

- رابط مصدر ومعرف محاولة ونتيجة قابلة لإعادة القراءة
- لا عاملان يكتبان الملفات نفسها؛ لا اعتبار check-before-insert قفلاً ذرياً

## W02 — فتح بوابة قبول التسجيل والمحاكاة

المهمة الأصلية: `HRB-PHASE1-ONBOARDING-EXTRACTION-20261018`؛ الأولوية: 0.

استأنف PR79. عالج سبب startup_failure من دليل صلاحيات/خدمة Actions عند إتاحته أو استخدم منفذ تطوير معزولاً مصرحاً موجوداً. لا تستخدم الإنتاج أو تغيّر الحمايات. نفذ بوابة PostgreSQL الحالية بعد استعادة المنفذ، ثم check:onboarding وtest:onboarding وbuild:onboarding على SHA محدد.

معيار القبول:

- تسجيل وجلسة ثم مسح/إدخال يدوي ثم حفظ واستئناف ومراجعة وصنف واحد
- إعادة الطلب لا تكرر الصنف؛ المؤسسة الثانية لا تقرأ بيانات الأولى
- نتائج PostgreSQL وTypeScript/build والمتصفح مرتبطة بنفس المصدر؛ الاختبارات المتخطاة ليست قبولاً

## W03 — الانتقال من المحاكاة إلى الدخول الحقيقي

المهمة الأصلية: `HRB-PHASE1-ONBOARDING-EXTRACTION-20261018`؛ الأولوية: 1.

جهز داخل المسار القائم شاشة توضح وضع المحاكاة وهوية المؤسسة وحالة التفعيل. تحقق من تسجيل الدخول والخروج وانتهاء الجلسة ومنع تجاوز الدعوة والصلاحيات. لا تحول البيانات الاصطناعية إلى مبيعات فعلية. دخول عميل حقيقي ينتظر الجلسة والتفويض وتفعيل المزود عبر مساره الآمن.

معيار القبول:

- لا اختلاط بين مؤسسة الاختبار والعميل
- قراءة راجعة لجلسة وحفظ حقيقيين في بيئة الاختبار
- قائمة دقيقة لما يحتاج تفعيل المالك؛ لا عدّ configured نجاح مصادقة

## W04 — فهرسة المكتبات والأكواد والمهارات

المهمة الأصلية: `HRB-EVOLUTION-20261018-11`؛ الأولوية: 1.

أعد استخدام asset:inventory وSPDX SBOM القائمين. اربط كل مكتبة/مكوّن/حركة واجهة بالمهمة والملف والإصدار والترخيص وحالة الاستخدام والأمان والتكلفة والبديل. اقرأ lockfile الفعلي. ابحث في GitHub والمصادر الرسمية فقط لسد فجوة مثبتة؛ لا تضف أو تحدث مكتبة كل ساعة لمجرد وجود إصدار أحدث.

معيار القبول:

- فهرس للمصدر القابل للوصول مع تغطية ومفقودات معلنة
- لا أسرار أو نسخ كود طرف ثالث غير مرخص
- كل اقتراح تبنٍّ له سبب واختبار توافق؛ الموجود مناسب يعاد استخدامه

## W05 — إنتاج فيديو المنتج للعميل

المهمة الأصلية: `HRB-CONTENT-PIPELINE-20261013`؛ الأولوية: 1.

استأنف CP-03 قبل بناء خط جديد. أكمل دوام jobs/stage-runs والعزل ومنع التكرار والاستئناف، ثم بيانات منتج مصطنع وصور مأذونة → نص عربي → مشاهد → مونتاج بالمكونات الموجودة → ملف فيديو قابل للتشغيل → مراجعة المالك. أضف سعر المنتج ورابطه وفق بيانات موثقة، وجهز التصدير لمتاجر العميل ومنها سلة وزد عند اكتمال الموصل.

معيار القبول:

- فيديو عمودي مقترح 15–30 ثانية بهوية التاجر ووصف وسعر متطابقين مع المدخل
- إعادة التشغيل بعد الفشل لا تعيد شراء توليد ناجح ولا تكرر النشر
- حفظ رابط الملف والمدة والتكلفة المقاسة وحالة الحقوق؛ لا وعد بزمن 10–15 دقيقة بلا قياس
- النشر الخارجي مرحلة مفوضة مستقلة، وليس شرطاً لإنتاج مسودة مفيدة

## W06 — محاكاة كاشير وجهاز دفع متوافق

المهمة الأصلية: `HRB-EVOLUTION-20261018-14`؛ الأولوية: 2.

ابدأ بمسار أصناف → سلة → طلب دفع محاكى → نتيجة → إيصال → قراءة راجعة. افصل terminal_id وpayment_attempt_id وorder_id. اختبر النجاح والرفض والإلغاء وانقطاع الشبكة وعودة رد متأخر وتكرار callback. لا تعِد الطلب المالي تلقائياً إذا كانت النتيجة مجهولة. قبل الربط المادي حدد الموديل ومزود الخدمة وSDK/ECR المعتمد.

معيار القبول:

- لا فاتورة/خصم/حركة مكررة عند تكرار النتيجة
- النتيجة المجهولة تبقى غير محسومة حتى تحقق رسمي
- اختبارات محاكاة معلّمة؛ لا تحصيل أو بيانات بطاقة أو ادعاء اتصال مدى

## W07 — شرح قطاعي وتدرج المهارات

المهمة الأصلية: `HRB-EVOLUTION-20261018-14`؛ الأولوية: 2.

صمم مسارات للبقالة/التجزئة، قطع الغيار/الورش، والمتجر الإلكتروني القائم. لكل مسار مشكلة ومثال تشغيل وفيديو شرح وخطوة تجربة واحدة. سلم المهارة: تجربة محاكاة → تشغيل يومي → تكامل مأذون → أتمتة مفوضة. اشرح القيمة بلغته؛ اجعل تفاصيل المزود والمكتبات في الإعدادات الفنية.

معيار القبول:

- رسالة واحدة ودعوة إجراء واحدة لكل قطاع
- مقاييس عملية: إتمام أول مهمة، زمنها، أخطاؤها ونجاح الاستئناف
- إنتاج المحتوى خدمة للعميل؛ لا ادعاءات تفوق غير مختبرة


## تشغيل بوابة التسجيل الموجودة

هذه أوامر تسلّم لمنفذ تطوير مصرح ومعزول، بعد فحص تعريف CI وتهيئة PostgreSQL الاصطناعي الحالي. لا تشغّلها على إنتاج أو قاعدة عميل، ولا تنشئ متغير DATABASE_URL من التخمين. استخدم الإصدار والملف المجمد المحددين في المصدر:

```sh
pnpm install --frozen-lockfile
# بعد تهيئة قاعدة الاختبار المعزولة بآلية CI الحالية:
pnpm check:onboarding
pnpm test:onboarding
pnpm build:onboarding
pnpm asset:inventory
```

ترتيب CI الحقيقي يتضمن provision-test-database بين التثبيت والاختبارات. اقرأه قبل التنفيذ؛ لا تستخدم الأمر دون إعداد قاعدة الاختبار. لا تتحول اختبارات SKIPPED إلى PASS.
بعد قبول الصنف، انتقل إلى أول حركة مخزون صريحة مع readback وعزل ومنع التكرار. لا تتخط بوابة الصنف.

## تسليم Cursor وSlack وn8n

التصميم المقصود: GitHub يحفظ المصدر والأوامر؛ n8n ينظم المهمة ويستقبل إيصالها؛ Cursor ينفذ الحزمة المحددة؛ Slack يعرض الأمر والنتيجة في الخيط الصحيح. الجدولة القائمة في ChatGPT هي المنسق الحالي. لا تضف مؤقت n8n ثانياً يرسل نفس العمل بالتزامن.

حالة هذه الدورة: الأوامر تحفظ في GitHub وسجل n8n؛ إرسالها إلى Cursor أو Slack محجوب، ولا يوجد إيصال إرسال لهما. لا ينتج إدراج سجل n8n مهمة Cursor تلقائياً.
المطلوب قبل فتح هذا المسار:

1. ربط Slack عبر OAuth/المسار الآمن وتحديد workspace/channel/owner المسموحين وتوقيع الأحداث.
2. ربط Cursor API بمخزن اعتماد آمن والتحقق القرائي من الهوية والوصول للمستودع. لا تطلب مفتاحاً في المحادثة ولا تستخدم الاعتماد العام مجهول الغرض.
3. إكمال trusted owner adapter، transactional task store، الحجز، outbox، الرد الأصلي والاستئناف المحدود. لا تحويل البوابات إلى true ثابت.
4. مراجعة واجهة Cursor الفعلية وقت التنفيذ: إعادة استخدام المهمة وPR الحاليين ومنع إنشاء branch/PR تلقائي غير مطلوب. طلب الكود الحالي في وضع plan ولا ينفذ هذه الحزم.
5. إثبات محاولة اصطناعية واحدة: قبول واحد عند تكرار الحدث، run مرتبط بالمهمة، نتيجة محفوظة، رد واحد في الخيط، واستئناف بعد الانقطاع. اختبر رفض هوية/قناة أخرى والإيقاف والمهلة.
6. بعد نجاح الربط، حدّث نفس المجدول ليعتمد القناة المتحققة؛ لا تسمح لبوتات بالاستدعاء المتبادل بلا حد. لا تفعّل فوترة استخدام غير محدودة.

## نافذة أولى من 15 دورة

| الدورات المستهدفة | الناتج | شرط الانتقال |
|---|---|---|
| 1–2 | سجل الأوامر والفهرس وتحديد/إصلاح منفذ القبول | HEAD ومصدر التنفيذ وصلاحياته مثبتة |
| 3–5 | تسجيل ومحاكاة وجلسات وحفظ واستئناف وصنف واحد | PostgreSQL والعزل ومنع التكرار مقبولة |
| 6–8 | دورة كاشير محاكية وحالات فشل وربط مخزون اختباري | قبول الصنف أولاً؛ لا تحصيل |
| 9–12 | خط محتوى دائم وفيديو منتج اصطناعي قابل للتشغيل | CP-03 وحقوق الأصول وحدود المزود مثبتة |
| 13–15 | شروح قطاعية ومصفوفة جاهزية دخول حقيقي | أدلة الوظيفة، ثم تفعيل الحساب المطلوب |

هذا ترتيب مرن؛ عند عائق مثبت انتقل لمهمة مستقلة ذات قيمة، ولا تكرر الفحص نفسه أو تضع موعد تسليم زائفاً.

## الجهاز: ثلاث بدائل قابلة للمفاضلة

لا توجد في هذه المحادثة لوحة موديل/مواصفات الجهاز المقصود. الهاتف/الحاسوب/الطابعة/جهاز مدى مكونات مقترحة، وليس جرداً لمعدات تم التحقق منها.

| البديل | المكونات والربط | الفائدة | شرط الاختبار/الفشل |
|---|---|---|---|
| تقليدي — البداية الأنسب للمحاكاة | حاسوب أو تابلت موجود + HRB + قارئ/كاميرا موثقة + طابعة مناسبة، وجهاز دفع منفصل | أسرع تحقق للمسار وأقل اعتماد على نوع terminal | تجربة السلة والإيصال وإعادة التشغيل؛ لا يفترض تطابق حالة الجهاز البنكي من إدخال يدوي |
| متكامل — بعد معرفة المزود | جهاز POS يدعم تطبيقات معتمدة أو ECR/SDK رسمي + هوية terminal وربط نتائج الدفع | نقل المبلغ والمرجع واستعادة النتيجة داخل سير التاجر | مزود وموديل وإصدار وبيئة اختبار؛ الفشل/timeout لا يسمح بتحصيل مكرر |
| تجريبي — حزمة HRB بعلامتها | محطة تجارية معيارية مع برنامج HRB وأجهزة طرفية معتمدة، والدفع عبر المزود | إعداد وصيانة وتجربة متسقة للعميل | حساب تكلفة/صيانة/ضمان واختبار نموذج فعلي؛ لا تصنيع أو اعتماد أو سعر مجاني مثبت |

لا نعدل firmware جهاز البنك أو نزيل إدارته. لا توجد مواصفة جهد أو pinout أو استطاعة مثبتة؛ استخدم تغذية المصنع فقط، ولا تقترح توصيلاً داخلياً.
ابدأ اختباراً رقمياً بمدخلات مصطنعة. يلزم 10 سيناريوهات على الأقل: نجاح، رفض، إلغاء، مهلة، انقطاع قبل الرد، رد متأخر، callback مكرر، محاولة إعادة فتح السلة، عزل تاجر آخر، قراءة الحالة بعد إعادة التشغيل. هذه خطة قبول غير منفذة.
بيانات البطاقة وPIN لا تدخل HRB؛ يحتفظ المسار بمراجع المزود الضرورية فقط. تفعيل دفع فعلي أو تجربة تحصيل يحتاج إعداداً وتفويضاً محددين.

## توضيح عرض الكمبيوتر

راجعنا مصادر رسمية في 21 أكتوبر 2026. صفحة دفترة تذكر مرونة تشغيل نقاط البيع على الأجهزة التي يختارها العميل؛ لم يثبت من الصفحات المفحوصة عرض كمبيوتر مجاني. شروط فلك كارت تذكر هدية كمبيوتر مرتبطة بشراء المتجر، بنوع تختاره المنصة وكمية محدودة وشروط تسليم. لا تعتبر النص تأكيداً لتوفر العرض الآن. افحص العرض الحالي قبل أي قرار شراء.

لا يبدأ HRB بوعود جهاز مجاني. المقترح التجاري: «استخدم جهازك الحالي» أولاً؛ ثم حزمة جهاز وتجهيز اختيارية بعد قياس تكلفة الدعم والتوافق. الجهاز وسيلة تشغيل لا يغطي ضعف الوظيفة.

## اللغة التسويقية والخدمة

| العميل | العبارة المقترحة | التجربة الأولى | الفيديو المطلوب إنتاجه |
|---|---|---|---|
| بقالة أو تجزئة | رتّب أصنافك ومبيعاتك واعرف ما يحتاج إعادة طلب | محاكاة صنف وسلة وإيصال | عرض منتج/عرض أسبوعي ببيانات التاجر |
| قطع غيار أو ورشة | اربط القطعة والعمل والمخزون في مسار واضح | البحث عن قطعة ثم مسودة أمر خدمة | شرح قطعة أو خدمة وطلب واضح |
| تاجر سلة/زد أو متجر قائم | أدِر عملك وجهز محتوى منتجاتك مع متجرك الحالي | بيانات منتج مأذونة ثم مسودة فيديو وتصدير | فيديو منتج بهوية المتجر ورابطه الصحيح |

درجات العميل: جرّب → شغّل → اربط → أتمت. لكل درجة وظيفة قابلة للاختبار، لا عدد ميزات معلن بلا دليل.
الفيديو القابل للشراء وعرض المقاطع وإنتاج الفيديو والتوزيع أربع قدرات مختلفة؛ سجل جاهزية كل منها على حدة.

## قاموس حالات موحد

| المصطلح | معناه |
|---|---|
| أمر محفوظ | نص قابل للاستئناف في سجل معلوم |
| مُرسل | إيصال تسليم من القناة المقصودة |
| جارٍ | run/worker قائم مرتبط بالمهمة |
| محاكاة | بيانات/مزود اصطناعي، بلا أثر تجاري فعلي |
| مختبر | تجربة موصوفة بنتائج مرتبطة بالنسخة |
| متصل | مصادقة واتصال مقاسان، لا مجرد إعداد |
| منشور | نسخة منشورة؛ لا يثبت اكتمال سير العمل |
| مكتمل | وظيفة + حفظ/قراءة راجعة + عزل/تكرار + دليل قبول مناسب |

## المصادر

- [PR79](https://github.com/halavhrb-core/hrb-engine/pull/79) و[PR78](https://github.com/halavhrb-core/hrb-engine/pull/78).
- [حالة CI للكود السابق](https://github.com/halavhrb-core/hrb-engine/actions/runs/39308822284).
- [Cursor Cloud Agents API](https://cursor.com/docs/cloud-agent/api/endpoints) و[Slack integration](https://cursor.com/docs/integrations/slack).
- [دفترة: نقاط البيع](https://www.daftra.com/برنامج-إدارة-نقاط-البيع/).
- [شروط فلك كارت — بند الهدايا](https://falakcart.com/terms-of-service).
- [جيديا: حلول نقاط البيع](https://www.geidea.net/ksa/ar/solutions/customer/point-of-sale).

لا يوجد في هذه الدورة تشغيل تطبيق جديد أو فيديو مولد أو جهاز موصول أو نشر إنتاج. تسجل الأدلة التشغيلية الجديدة في docs/operations/evidence/HRB_HOURLY_WORKORDERS_20261021.json.

## W05 attempt — CP-03 durable content jobs (2026-10-24)

**Command:** implement the existing CP-03 persistence requirement without creating a second content engine.

**Inputs:** the existing nine-stage `FAST_CONTENT_PIPELINE`, the 2026-10-13 content-pipeline checkpoint/evidence, PR79 head `acd8274e...`, migration conventions through 0071, and PostgreSQL-only tenant boundaries.

**Acceptance for this attempt:** additive durable job/stage/event schema; tenant-scoped replay/conflict; bounded lease/heartbeat and expired-worker recovery; dependency-safe stage starts; durable owner approval before publish draft; immutable evidence; no provider/publish/customer side effect.

**Result:** code head `b49d916b022bf18d142dc84c47e1465385afaf4f`. Local Node contracts **38/38 PASS**; exact GitHub file readback **7/7 PASS**. The change adds three tables and a database store over the existing pipeline. It does not create or publish a video.

**Boundary:** PostgreSQL migration/store behavior, restart recovery, frozen install, TypeScript, build and runtime remain unexecuted. GitHub Actions had produced no exact-head run at the recorded check. n8n preferences returned MCP `-32603`, so no table row was inserted.

**Next:** execute the exact code head against isolated PostgreSQL and require replay/conflict, two-tenant isolation, lease expiry/reclaim and durable approval readback receipts before connecting rendering or export.

## W05 attempt — CP-03 live PostgreSQL acceptance gate (2026-10-24)

**Command:** convert the previously unexecuted CP-03 database boundary into an exact-path live PostgreSQL gate inside the existing canonical CI.

**Inputs:** code head `68fdb333...`, the existing three-table CP-03 migration/store, the nine-stage pipeline, the existing PostgreSQL 16 service and full-schema provision step.

**Acceptance for this attempt:** same-key replay and changed-input conflict; two isolated tenants; foreign and active-lease rejection; heartbeat token rejection; expired-lease restart; dependency-safe parallel visual/voice stages; nine distinct successful stages; durable owner approval; exact cost/status readback; append-only tenant-scoped events.

**Result:** code head `d402029ce47bba3b0ad4df9e08f095b23fdb390d`; 11 live cases are wired into `hrb-canonical-ci.yml` without a new workflow or dependency. Local source contracts **39/39 PASS**; exact GitHub readback **4/4 PASS**.

**Execution truth:** exact-head run [40118885603](https://github.com/halavhrb-core/hrb-engine/actions/runs/40118885603) ended `startup_failure` with zero jobs/check-runs. The PostgreSQL cases are **declared but not executed**. The local executor has no PostgreSQL/container runtime.

**Next:** owner restores Actions job creation, then rerun this exact SHA and require the CP-03 PostgreSQL, TypeScript and build receipts before rendering/export work.


## W06 attempt — durable cashier/payment simulation gate (2026-10-24)

**Command:** extend the existing retail/POS path with a durable payment simulation boundary; do not create a second cashier engine, call a provider, collect money, or store card/PIN data.

**Inputs:** existing mobile POS and cashier scope, existing PostgreSQL migration path, W06 ten-scenario acceptance plan, PR79 head `038647ff...`, and the canonical CI PostgreSQL 16 service.

**Acceptance for this attempt:** explicit `order_id`, `terminal_id` and `payment_attempt_id`; success/decline/cancel/timeout/disconnect; unknown state until a distinct late result; duplicate callback handling; one replay-safe receipt; completed-order reopen rejection; two-tenant isolation; restart readback; append-only events.

**Result:** code head `f9e3466c42643be9d47b58d1152bdf7bdda4ac71`. Added three PostgreSQL tables, a pure state contract, store, admitted retail router and the existing canonical CI steps. Local pure/source contracts **24/24 PASS**; exact GitHub readback **10/10 PASS**. Eleven live PostgreSQL cases are declared.

**Execution truth:** exact-head run [40124029010](https://github.com/halavhrb-core/hrb-engine/actions/runs/40124029010) ended `startup_failure` with zero jobs/check-runs. PostgreSQL, typecheck, build, tRPC runtime, browser, physical terminal and provider paths are **not executed**. No collection, invoice, stock movement, deployment or customer-data write occurred.

**Next:** restore Actions job creation and rerun the exact code SHA. Require the 11 disposable PostgreSQL cases plus TypeScript/build receipts before connecting the simulation to the cashier UI or any physical ECR/SDK.


## W06 payment simulation concurrency closure — 2026-10-24

**Command:** make same-key starts and completion evidence deterministic under database concurrency without connecting a cashier UI, ECR or payment provider.

**Inputs:** PR79 head `a5319553...`, the existing W06 attempt/event/receipt store, PostgreSQL transaction path, and canonical CI database service.

**Acceptance for this attempt:** 12 same-key concurrent starts produce one attempt and 11 replays; competing changed payloads produce one accepted request and one explicit idempotency conflict; 8 identical callbacks produce one result event; 8 receipt requests produce one receipt and one immutable receipt event; tenant/order locks remain scoped.

**Result:** code head `32898e639d47faaa2f21ba34983a7e554f851970`; local pure/source contracts **26/26 PASS**; exact changed-file readback **4/4 PASS**. The PostgreSQL gate now declares 14 cases.

**Execution truth:** exact-code run [40127831863](https://github.com/halavhrb-core/hrb-engine/actions/runs/40127831863) ended `startup_failure` with **0 jobs and 0 check-runs**. Thus the concurrent PostgreSQL operations, typecheck and build are declared but **not executed**.

**Next:** owner restores GitHub Actions job creation and reruns exact code SHA `32898e639d47faaa2f21ba34983a7e554f851970`; require all 14 disposable PostgreSQL cases plus TypeScript/build receipts before UI/ECR work.


## W03 payment simulation runtime boundary — 2026-10-25

**Command:** prevent the cashier/payment simulation API from using production or ordinary customer runtime while preserving one isolated synthetic acceptance path.

**Inputs:** PR79 head `367c30d2...`, existing W03 onboarding session separation, W06 attempt/event/receipt API, canonical tenant membership and cashier scope.

**Acceptance for this attempt:** production always denied; isolated-test environment required; only loopback PostgreSQL with a synthetic/test/acceptance database name; exact server-configured tenant and actor match; no tenant from request input; explicit `SIMULATION` on start/result/receipt/readback; existing terminal scope retained.

**Result:** code head `1b1602f5dcfe371aad2e98891f38eabc5fa3645c`; local pure/source contracts **31/31 PASS**; exact changed-file readback **4/4 PASS**. One initial source-count assertion was updated to verify the four operation bindings after the literal was centralized, then the full suite passed.

**Execution truth:** run [40171477081](https://github.com/halavhrb-core/hrb-engine/actions/runs/40171477081) ended `startup_failure` with **0 jobs and 0 check-runs**. No HTTP session matrix, PostgreSQL, typecheck, build, customer database or production path executed.

**Next:** restore Actions job creation and rerun exact SHA `1b1602f5dcfe371aad2e98891f38eabc5fa3645c`; require runtime deny/allow, 14 PostgreSQL, TypeScript and build receipts before cashier UI or ECR/SDK integration.


## W07 attempt — resumable sector guidance metrics (2026-10-25)

**Command:** deliver the existing W07 sector brief as one source-backed, measurable package without creating another sector engine, store, connector or customer UI shell.

**Inputs:** PR79 head `97e1f2c1...`, canonical business activity routes, the existing `sectorTemplateSetup` namespace, PostgreSQL-only migrations, and W07 acceptance fields for first-task completion, time, errors and resume success.

**Acceptance for this attempt:** three bounded tracks; one message/CTA/first task per track; fixed evidence ladder; e-commerce as a channel overlay; video remains a brief until a playable asset exists; tenant/actor isolation; replay-safe start/resume/error/complete; append-only evidence and readback metrics.

**Result:** code head `086afd90e61694e37f46d395a1d68136baa68b4e`; local pure/source contracts **20/20 PASS**; exact changed-file readback **10/10 PASS**. Eight live PostgreSQL cases are wired into the existing CI. No Salla/Zid/provider connection, video, order, invoice or inventory movement was created.

**Execution truth:** run [40175175687](https://github.com/halavhrb-core/hrb-engine/actions/runs/40175175687) ended `startup_failure` with **0 jobs and 0 check-runs**. PostgreSQL, tRPC runtime, TypeScript and build are declared but unexecuted.

**Next:** restore Actions job creation and rerun exact SHA `086afd90e61694e37f46d395a1d68136baa68b4e`; require the W07 PostgreSQL receipt plus TypeScript/build before customer UI exposure.


## W03 command — isolate onboarding access and refresh credentials (2026-10-25)

**Command:** continue W03 inside the existing onboarding runtime; prevent platform access/refresh credentials from entering or being rewritten by the isolated registration preview.

**Inputs:** PR79 head `66f58810f0d5c938739f5728f1be66e8ad509582`; existing `app_session_id`, `hrb_refresh_token`, `hrb_onboarding_session`, canonical auth router and onboarding HTTP suite.

**Acceptance:** one shared platform refresh-cookie constant; platform bearer/access/refresh credentials removed; only onboarding access/refresh names mapped; outgoing writes and clears remain in onboarding namespace; both preview credentials capped at eight hours; OAuth state preserved; repeatable source/HTTP contracts; exact-SHA receipt.

**Result:** code head `fd5091383518c0216910aba5d7a00625459a1ebf`; local pure contracts **7/7 PASS**; exact changed-file readback **5/5 PASS**. Two scoped HTTP cases were added but did not execute. No customer data, provider call, dependency change, production write, merge or deployment.

**Execution truth:** run [40179453735](https://github.com/halavhrb-core/hrb-engine/actions/runs/40179453735) ended `startup_failure` with **0 jobs**. HTTP, TypeScript, PostgreSQL, build and browser/provider acceptance remain blocked. n8n reads returned transient `-32603`, so no row was inserted.

**Next:** restore Actions job creation and rerun exact code SHA `fd5091383518c0216910aba5d7a00625459a1ebf`; accept the isolation only after HTTP/session, onboarding PostgreSQL, TypeScript and build receipts pass.


## W03 command — prove OTP login and refresh rotation on the isolated namespace (2026-10-25)

**Command:** extend the existing W03 boundary through real HTTP authentication and database session rotation without using a provider, customer identity or production database.

**Inputs:** PR79 head `6afaaa255a886e6bc890bd4cff7ac009b70599d2`; canonical OTP auth router; isolated access/refresh cookie boundary; existing disposable PostgreSQL and loopback SMTP acceptance suite.

**Acceptance:** enrolled tenant requests and verifies a login OTP; only onboarding access/refresh names are emitted; a valid token relabeled as platform `hrb_refresh_token` is rejected without revoking the onboarding session; the correctly named token rotates; tenant journey readback succeeds; database records one active session after rejection and one active/one revoked session after rotation.

**Result:** code head `fb774835b9fa11191fd3249a3419cd1313332261`; direct middleware contract **9/9 PASS** locally; exact GitHub readback **2/2 PASS**. One database-backed HTTP case was added but not executed.

**Execution truth:** no Actions run or commit status was associated with the exact code SHA at the 2026-10-25T10:05:29Z check, and no approved disposable PostgreSQL runtime is available locally. PostgreSQL HTTP, TypeScript and build remain unexecuted. No customer data, provider call, production write, merge or deployment occurred. n8n remains transiently blocked by `-32603`; no row was inserted.

**Next:** execute exact code SHA `fb774835b9fa11191fd3249a3419cd1313332261` in canonical CI; require the OTP/refresh rotation case and the existing onboarding PostgreSQL, TypeScript and build receipts before accepting session isolation.


## W03 command — replace stateless preview login with revocable browser sessions (2026-10-25)

**Command:** make every current registration/login path issue one server-backed access/refresh pair, refresh the isolated client once on authorization expiry, and give the owner a real all-device logout that invalidates database sessions.

**Inputs:** PR79 head `d64bd4772725ca852738ace84b1f2ec449724072`; the existing sessions table and 30-minute signed access token; onboarding cookie boundary; email/password/Google/Microsoft routes; canonical PostgreSQL/SMTP acceptance suite.

**Acceptance:** access cookie is session-backed; refresh rotates; platform credential names cannot enter the isolated surface; all current auth paths use the same issuer; the client retries only after successful same-origin refresh; all-device logout revokes every session for one user, clears isolated credentials and does not affect the second institution.

**Result:** code head `f6b236f17ecde975669650ce3bbb50a112d5871c`; direct middleware contracts **9/9 PASS**; exact changed-file readback **13/13 PASS**. Two database-backed session cases are declared: rotation with rejected platform-name substitution, and all-device revocation with cross-tenant preservation.

**Execution truth:** the PostgreSQL/SMTP cases, provider callbacks, TypeScript and build are unexecuted. No Actions run or commit status was associated with the exact code SHA at the 2026-10-25T11:06:31Z check. No provider/customer/production write, merge or deployment occurred. n8n remained blocked by `-32603`; no row was inserted.

**Next:** execute exact code SHA `f6b236f17ecde975669650ce3bbb50a112d5871c` through the canonical onboarding gate; require both session cases plus the existing PostgreSQL, TypeScript and build receipts before accepting registration-session behavior.

## W03 command — serialize refresh rotation and fail closed on all-device logout (2026-10-25)

**Command:** close concurrent browser-session refresh and false-success logout gaps inside the existing authentication/session store; do not add a second identity engine, database or provider.

**Inputs:** PR79 head `931f4a3bf909b9e11dcc1633bdbdb92a048a9998`; existing PostgreSQL sessions table, server-backed access/refresh cookies, isolated onboarding namespace, and disposable two-institution HTTP suite.

**Acceptance:** lock the presented refresh row; eight concurrent retries create one successor session and receive one successor refresh value; retries are recoverable only inside a ten-second grace window; reuse afterward revokes all sessions; raw refresh values remain unstored; all-device logout commits revocation plus audit before clearing cookies and returns `revokedSessions`.

**Result:** code head `f120b5e81d7fb860a662a67cb0398d48383430da`; local dependency-free policy contracts **7/7 PASS**; exact GitHub changed-file readback **7/7 PASS**. The PostgreSQL/HTTP suite now declares three session cases, including eight-way refresh concurrency and two-institution isolation.

**Execution truth:** no Actions run or status was associated with the exact SHA at the 2026-10-25T12:00:26.000Z check. PostgreSQL concurrency, TypeScript and build are **declared but unexecuted**. No customer data, provider call, dependency addition, production write, merge or deployment occurred. n8n preferences returned transient `-32603`; no row was inserted.

**Next:** execute exact SHA `f120b5e81d7fb860a662a67cb0398d48383430da` through the canonical onboarding gate; require all session PostgreSQL cases, TypeScript and build receipts before accepting the login package.

## W03 command — bind retry recovery to the originating request context (2026-10-25)

**Command:** close stolen-token replay inside the existing ten-second refresh retry window without adding a new identity service, table, library or provider.

**Inputs:** PR79 head `7b589f77bce210fd346834cae949ac13ce067ed7`; the existing row-locked refresh transaction, isolated onboarding cookie boundary, PostgreSQL sessions/audit tables and disposable two-institution HTTP suite.

**Acceptance:** derive the successor from old refresh value + server secret + normalized request context; preserve same-context concurrent retry recovery; on a different-context predecessor replay revoke the full user session chain, append one `refresh_token_context_mismatch` audit, deny both replay and successor, and store no raw context in the token field.

**Result:** code head `6ff3bdd97346cc73035527334ac557911ba1ec40`; local dependency-free policy contracts **8/8 PASS**; exact GitHub changed-file readback **5/5 PASS**. A fourth PostgreSQL/SMTP session case is declared for different-context replay, zero active sessions and one audit receipt.

**Execution truth:** no Actions run or commit status was associated with the exact SHA at `2026-10-25T13:03:28.000Z`. All four PostgreSQL/SMTP session cases, TypeScript and build are **declared but unexecuted**. No customer data, provider call, dependency addition, production write, merge or deployment occurred. n8n preferences returned transient `-32603`; no row was inserted.

**Next:** execute exact SHA `6ff3bdd97346cc73035527334ac557911ba1ec40` through the canonical onboarding gate; require all four session cases, TypeScript and build receipts before accepting registration-session behavior.

## W03 command — active-device inventory and exact-session revocation (2026-10-25)

**Command:** let the signed-in owner see and end individual browser sessions through the existing PostgreSQL session store; expose no raw IP/user-agent and add no second identity engine.

**Inputs:** PR79 head `4d15c22fdd3e072941db853a2b777064fba62853`; verified access-session claims, current sessions/audit tables, isolated onboarding route allow-list and two-institution disposable HTTP suite.

**Acceptance:** list only active unexpired sessions for the verified user + tenant; mark exactly one current session; return only broad device/browser labels and timestamps; deny foreign/already-revoked targets; commit one exact revocation and audit before returning success; clear cookies only when the current session is the target; refresh UI by server readback.

**Result:** code head `7ba57fc266ad217bfbdf25b62b0d5bc0c0acc45f`; local session-policy contracts **14/14 PASS**; exact GitHub changed-file readback **9/9 PASS**. A fifth PostgreSQL/HTTP session case is declared for list isolation, safe response shape, exact-device revocation, audit/readback and current-session invalidation.

**Execution truth:** no Actions run or status was associated with the exact SHA at `2026-10-25T14:03:15.000Z`. PostgreSQL/HTTP, TypeScript and build are **declared but unexecuted**. No customer data, provider call, dependency addition, production write, merge or deployment occurred. n8n preferences returned transient `-32603`; no row was inserted.

**Next:** execute exact SHA `7ba57fc266ad217bfbdf25b62b0d5bc0c0acc45f` through the canonical onboarding gate; require all five session cases, TypeScript and build receipts before accepting device-session management.



## W03 command — resumable onboarding journey telemetry (2026-10-25)

**Command:** record where the authenticated onboarding owner starts, pauses, resumes and stops across the existing registration sections, with server-measured duration and fixed delay reasons; do not collect raw URLs, network/browser identifiers or free text.

**Inputs:** PR79 head `c699e0f7a8bc71b1a32ddfad4b9813ae1ad40b61`; the existing isolated onboarding HTML/app/session boundary; the existing append-only `business_onboarding_audit_log`; no new table, database or dependency.

**Acceptance:** seven allow-listed page codes; explicit ordered events; PostgreSQL tenant-scoped serialization; exact replay without duplicate insertion; changed replay/sequence gap/cross-actor reuse rejected; current actor/tenant-only readback; unfinished duration remains null; fixed privacy-safe reasons only.

**Result:** code head `9e6d62a47590ce5da40d4a7ade7a65520f14a1d9`; local policy/source contracts **15/15 PASS**; exact GitHub readback **6/6 PASS**. The browser module is loaded by the existing onboarding HTML and the two bounded REST routes are inside the existing onboarding allow-list.

**Execution truth:** no Actions run or commit status exists for the exact SHA at `2026-10-25T15:12:36.863Z`. PostgreSQL/HTTP, TypeScript, build and browser acceptance are unexecuted. No customer data, provider call, dependency addition, production write, merge or deployment occurred. n8n returned transient `-32603`; no row was inserted.

**Next:** execute the exact SHA in canonical CI and require unauthenticated denial, concurrent replay/conflict, two-tenant and two-actor isolation, open-duration null semantics, measured terminal/block duration, TypeScript and build receipts.

## W03 command — owner-visible journey resume and complete-visit readback (2026-10-25)

**Command:** close the readback and retry gaps in the existing onboarding journey path, expose a bounded owner resume panel, and add actual disposable-PostgreSQL cases without creating a second telemetry store or expanding platform scope.

**Inputs:** PR79 head `84ad423a5065692217f3eb9c65b09230c0b93f23`; existing `ONBOARDING_PAGE_EVENT` audit records, verified onboarding session boundary, seven fixed page codes, and the canonical disposable PostgreSQL/SMTP suite.

**Acceptance:** later client events never overtake a failed head event; anonymous queued visits are discarded; online recovery uses bounded backoff; readback selects whole visits rather than row tails; latest 20 visits are tenant/actor scoped; explicit successful section actions close visits; unfinished duration remains null; PostgreSQL tests cover denial, replay/conflict, timing, isolation, eight-way concurrency and bounded complete-visit readback.

**Result:** code head `7d9f878c5c2924bd06718d43b6f1cbaf5fb1663d`; local source/policy contracts **19/19 PASS**; exact GitHub readback **5/5 PASS**. Four actual PostgreSQL/HTTP telemetry tests were added to the existing acceptance suite, replacing the earlier evidence-only declaration.

**Execution truth:** the four PostgreSQL tests, TypeScript, build and browser behavior are unexecuted; no Actions run or status existed for the exact SHA at `2026-10-25T16:06:06.000Z`. The client retry queue is live-page memory only, not a durable offline outbox. No customer data, provider, production write, merge or deployment occurred. n8n returned transient `-32603`; no row was inserted.

**Next:** execute exact SHA `7d9f878c5c2924bd06718d43b6f1cbaf5fb1663d` in canonical CI and require all four telemetry cases plus full onboarding PostgreSQL, TypeScript, build and browser receipts before acceptance.

## W03 command — acknowledged same-tab journey reload outbox (2026-10-25)

**Command:** make accepted onboarding journey continuations survive a same-tab page reload while preventing anonymous `STARTED` events, identity data or free text from entering browser storage.

**Inputs:** PR79 head `f9cb7480270937c44a5f701de7e4c52ad490e858`; the existing ordered in-memory queue, verified journey endpoint, fixed page/event/reason codes and server sequence/scope enforcement.

**Acceptance:** persist only sequence 2+ after server acknowledgement of `STARTED`; restore exact ordered fixed-code events after reload; reject unknown keys/codes, sequence one, invalid UUIDs, non-increasing visits and queues above 100; keep tenant, actor, URL, IP, browser identifier and free text out of storage; discard a visit on 401/400/409; wire the new policy tests into the canonical onboarding test command.

**Result:** code head `003cc06185b7896fd641e5299279b411780d35a8`; dependency-free policy/source contracts **26/26 PASS**; exact GitHub changed-file readback **5/5 PASS**. No dependency, table, endpoint or alternate queue was added.

**Execution truth:** same-tab reload recovery is source-ready, not browser-accepted. Tab close/browser restart/cross-device durability is not claimed. The four existing telemetry PostgreSQL/HTTP cases, TypeScript, build and browser acceptance are unexecuted; exact code head had 0 Actions runs and 0 statuses. No production/customer/provider/merge/deploy action occurred. n8n returned transient `-32603`; no row was inserted.

**Next:** execute exact SHA `003cc06185b7896fd641e5299279b411780d35a8` in canonical CI and require the four journey PostgreSQL/HTTP cases, TypeScript, build, and a real reload receipt proving one accepted continuation with no duplicate or cross-owner attribution.

## W02/W03 command — behavioral reload delivery and exact startup-failure receipt (2026-10-25)

**Command:** first re-check the exact CI bottleneck, then convert the same-tab journey outbox from source-only wiring into a directly executable delivery coordinator without changing server scope or adding a second store.

**Inputs:** PR79 head `cc6c37faa44951c06fbf758265519bb8d87ff77c`; canonical workflow blob `fc44cb1731be593e8b6efd4716ea4d87197bafb3`; existing fixed-code outbox, ordered journey endpoint and canonical onboarding test command.

**Acceptance:** an exact-head Actions receipt distinguishes pre-job startup from test failure; coordinator tests prove no pre-ack persistence, post-ack sequence 2+ persistence, reload restore/clear, whole-visit rejection cleanup, non-destructive overflow, corrupt-data removal and storage-denial fallback; the browser tracker uses the coordinator; no identity/URL/free text is added.

**Result:** code head `efe5ad2c6731fe5bccdc613165807f309e7e4c5a`; local contracts **33/33 PASS**, including **7/7 delivery behaviors**; exact GitHub changed-file readback **5/5 PASS**. Exact Actions run [40219816717](https://github.com/halavhrb-core/hrb-engine/actions/runs/40219816717) ended `startup_failure`, `BuildFailed`, with **0 jobs**.

**Execution truth:** no workflow was manually dispatched or rerun. PostgreSQL/HTTP, TypeScript, build and actual browser reload remain unexecuted. GitHub repository/organization Actions settings, policy and billing are unavailable to the connector. No customer data, production write, provider call, merge or deployment occurred; n8n returned transient `-32603` and no row was inserted.

**Next:** the owner restores Actions job creation from repository/organization settings, policy or billing, then reruns exact SHA `efe5ad2c6731fe5bccdc613165807f309e7e4c5a` and requires the four journey PostgreSQL cases, TypeScript, build and a real browser reload receipt.

## W04 command — scoped onboarding component inventory gate (2026-10-25)

**Command:** while the canonical acceptance workflow remains blocked before job creation, make the existing onboarding artifact package gate emit an exact, auditable component register rather than package names alone.

**Inputs:** PR79 head `0e082a28f3c7afbc7616b5c615ebd1de1ba79256`; Vite client module graph; esbuild server external-import graph; `config/onboarding-runtime-lock.json`; existing SBOM license normalization and four reviewed forbidden packages.

**Acceptance:** record name, exact version, license claim, location, purpose, customer impact, test evidence and explicit alternative decision; preserve missing/file-reference licenses as `NOASSERTION`; fail closed on missing identity/runtime lock, duplicate identity or forbidden components; retain explicit coverage gaps and `NOT_ACCEPTED`.

**Result:** code head `f417668be58cd8af05ca33f2c56bc492dcde3f66`; local behavior tests **9/9 PASS**; exact GitHub readback **6/6 PASS**; syntax **3/3 PASS**. Exact [Actions run 40224089407](https://github.com/halavhrb-core/hrb-engine/actions/runs/40224089407) ended `startup_failure / BuildFailed` with **0 jobs**.

**Execution truth:** the code path is present but no real `component-inventory.json` artifact was generated because the build never started. Installed license text, security, compatibility, performance, PostgreSQL, TypeScript, application tests and production runtime remain unverified. No dependency was installed or updated; no customer data, production write, workflow dispatch, merge or deployment occurred. n8n returned transient `-32603`, so no unverified or duplicate row was inserted.

**Next:** restore Actions job creation, rerun exact SHA `f417668be58cd8af05ca33f2c56bc492dcde3f66`, and inspect the generated component inventory and acceptance manifest together with the existing PostgreSQL/TypeScript/build receipts.

## W05 command — local Arabic product-video renderer acceptance (2026-10-25)

**Command:** close the missing local `VIDEO_COMPOSE` executor with a real playable synthetic artifact and cryptographic receipt, while keeping CP-03 durable-store connection blocked until PostgreSQL acceptance.

**Inputs:** PR79 head `9f7a759f3e770b1eb4df2502e63d847875da56e2`; the existing nine-stage content contract and CP-03 store; locally installed FFmpeg/ffprobe 6.1.1; two synthetic authorized images and fixed Arabic captions.

**Acceptance:** one to six workspace-confined images; Arabic subtitles; 720×1280 H.264/yuv420p plus AAC; ffprobe/readback and video/source/request SHA-256 receipt; atomic video/receipt save; identical replay without render; changed-request conflict; outside-workspace denial; no shell/network/provider/publish behavior; canonical CI command wiring without a second workflow.

**Result:** code head `fa47a5ab06b93c206547637ee157406437925dd4`; **2/2 tests PASS**. The generated disposable artifact is 4 seconds and 35,785 bytes, with video SHA-256 `82b827e2156c34c672c9d60f74fcbb31b63658094b018bbfb595ff3b8c9a78e7`; replay, conflict and path isolation passed. Exact GitHub source readback is **4/4 PASS**.

**Execution truth:** this is synthetic local video evidence, not a customer product artifact, CP-03 worker execution, owner review, export or publication. The exact code SHA had zero visible Actions runs/statuses at check; PostgreSQL, frozen install, project TypeScript, build and browser review remain unexecuted. No customer data, provider, dependency, production write, merge or deploy occurred. n8n returned transient `-32603`; no row was inserted.

**Next:** restore Actions job creation and execute the existing eleven-case CP-03 PostgreSQL gate plus renderer, TypeScript and build on the exact code SHA; after that acceptance, connect `VIDEO_COMPOSE` to durable stage leasing and owner review.

## W05 command — narrated offline owner-review bundle (2026-10-25)

**Command:** extend the existing local renderer with authorized narration and a tamper-evident offline review bundle; do not connect CP-03, approve, export or publish.

**Inputs:** PR79 head `c9c4c067610ba0442a92603d017172926679c859`; existing local renderer and canonical test command; synthetic authorized image and WAV narration; FFmpeg/ffprobe 6.1.1.

**Acceptance:** narration confined to the authorized workspace and allow-listed formats; real audio stream; loudness normalization plus 48 kHz stereo AAC; exact-duration trim/pad; midpoint JPEG preview; Arabic offline review page with no external URL/script and explicit not-published state; request/video/narration/preview/review hashes; replay, changed-narration conflict, path isolation and review-tamper rejection.

**Result:** code head `61e5e8d428eb7560f1245ae585ad07112d019a7c`; **4/4 tests PASS**; exact GitHub readback **2/2 PASS**. The narrated synthetic artifact is 3 seconds, 53,921 bytes, 720×1280 H.264/yuv420p with AAC stereo/48 kHz; video SHA-256 `4dabaf1cfcfb92625c7adc78a7282f1a2bf8b755a0428e370f533b4dfffafb86`.

**Execution truth:** synthetic local media only. Browser playback, measured human-Arabic narration quality, CP-03 PostgreSQL, TypeScript, build, server-backed owner decision, export and publication are unexecuted. The exact code SHA has zero visible Actions runs/statuses. No customer data, external provider, dependency, production write, merge or deployment occurred. n8n returned transient `-32603`; no row was inserted.

**Next:** restore Actions job creation and execute CP-03 PostgreSQL plus the narrated renderer, TypeScript and build on the exact code SHA; after acceptance bind it to durable leasing and server-backed owner review.


## W06 command — isolated cashier operational readback (2026-10-26)

**Command:** extend the existing cashier/payment simulation with a bounded, resumable, privacy-minimized operational readback; do not connect a payment provider, collect funds, issue a real invoice or move stock.

**Inputs:** PR79 head `42393fc1d3e97707a0f93895ffadfd561e3ebde0`; existing simulation state/store/router, terminal-scoped cashier authorization and PostgreSQL gate.

**Acceptance:** tenant and terminal filter on every read; 1–50 row bound; stable `created_at + payment_attempt_id` cursor with both parts required; no idempotency key, request hash or tenant identifier in list rows; summaries separated by currency; approved minor units preserved as text; explicit `SIMULATION / collected=false / redacted=true`; no provider/network/card data.

**Result:** code head `e9e66477b6ac77e4e6d702707fdd93915cbdc1b6`; dependency-free policy/persistence contracts **34/34 PASS**; shared-module import PASS; exact GitHub readback **6/6 PASS**. The PostgreSQL gate declares **16** cases after adding pagination, terminal/tenant isolation and currency-summary cases.

**Execution truth:** PostgreSQL cases executed 0/16; TypeScript, build and authenticated HTTP/browser readback are unexecuted. Exact head has zero visible Actions runs/statuses. n8n returned transient `-32603`, so no duplicate-unsafe row was inserted. No customer data, provider call, collection, invoice, stock movement, production change, merge or deployment occurred.

**Next:** restore Actions job creation; execute the simulation PostgreSQL gate, source contracts, TypeScript and build on the exact SHA; then require one authenticated synthetic terminal readback before client-page wiring.

## W07 command — resumable guidance stop and actor-scoped recent readback (2026-10-26)

**Command:** make the existing three sector first-task attempts explicitly stoppable and recoverable from a bounded recent list; do not build a second guidance engine or claim the sector business operation itself is complete.

**Inputs:** PR79 head `a7893e568e29fe6b1d4637baae3f245301d0c451`; existing three-track guidance catalog, tenant/actor-scoped attempt store, append-only event stream, admitted-tenant router and disposable PostgreSQL suite.

**Acceptance:** only five fixed stop reasons; one terminal append-only abandonment receipt; exact operation replay without duplication; resume/complete denied after stop; unknown duration stays null; 1–20 actor/tenant-scoped recent rows; stable complete timestamp+UUID cursor; no tenant/actor/idempotency/hash disclosure; no connector, payment, inventory or customer-data effect.

**Result:** code head `fb41874fd70f57e44cc5e657fe709fa754085ee7`; dependency-free source/persistence contracts **25/25 PASS**; shared-module import PASS; exact GitHub readback **7/7 PASS**. One additive migration extends the existing event constraint; no table or dependency was added. The PostgreSQL gate declares **10** cases.

**Execution truth:** PostgreSQL cases executed **0/10**; TypeScript, build and authenticated HTTP/browser behavior are unexecuted. The exact code head has zero visible Actions runs/statuses. n8n preferences/table reads returned transient `-32603`, so no duplicate-unsafe evidence row was inserted. No customer data, production write, business transaction, workflow dispatch, merge or deployment occurred.

**Next:** restore Actions job creation; execute the W07 PostgreSQL gate, source contracts, TypeScript and build on the exact SHA; require one authenticated owner stop/replay/recent-readback receipt before client resume-panel wiring.

## W07 command — stable owner recovery inbox (2026-10-26)

**Command:** make the existing recent sector-guidance attempts safe to page, filter and understand while they change; do not wire a client page before PostgreSQL acceptance.

**Inputs:** PR79 head `787524e039a4944599b41067aa4f59716dfac432`; existing fixed-code abandonment, actor/tenant-scoped recent query, append-only event stream and ten-case disposable PostgreSQL suite.

**Acceptance:** operational errors use a fixed allow-list; first page captures a database snapshot; every continuation requires snapshot timestamp plus stable updated-at/UUID tuple; attempts changed after the snapshot do not shift later pages; state filter is allow-listed; stopped reason and next action are explicit; privacy-sensitive scope/idempotency/hash fields remain omitted.

**Result:** code head `5db0e5df8f59991eb039e6ed0764972962acd9d7`; dependency-free source/persistence contracts **26/26 PASS**; shared-module import PASS; exact GitHub readback **6/6 PASS**. The existing PostgreSQL paging case now creates enough records for a real second page and declares update-between-pages, snapshot non-overlap, stop-reason, next-action, state-filter and actor-isolation checks.

**Execution truth:** PostgreSQL remains **0/10 executed**; TypeScript, build and authenticated HTTP/browser behavior are unexecuted. The exact code SHA has zero Actions runs/statuses. n8n reads returned transient `-32603`, so no duplicate-unsafe row was inserted. No table, dependency, customer data, production write, transaction, workflow dispatch, merge or deployment occurred.

**Next:** restore Actions job creation; run W07 PostgreSQL/source/TypeScript/build gates on the exact SHA and require an authenticated recovery-inbox receipt before client wiring.


## W01 command — fixed execution-truth vocabulary across existing W05/W06/W07 receipts (2026-10-26)

**Command:** add one fixed fail-closed vocabulary to the existing video, payment-simulation and sector-guidance result paths so a command, configuration, simulation or local test can never silently become a connection, acceptance or publication claim.

**Inputs:** PR79 head `84f04222dad5edbeab57565f1db3ee696b7b15cb`; owner terms أمر/محاولة/إيصال/محاكاة/مفعل/متصل/مختبر/منشور; existing W05 local renderer, W06 operational readback and W07 recovery inbox; no new database, connector, library or workflow.

**Acceptance:** exact eight-term Arabic dictionary; evidence reference required for receipts; authenticated round trip plus receipt required for connected; executed=passed plus receipt required for tested; target receipt plus exact deployed/observed SHA parity required for published; explicit synthetic vs authorized-local video mode; W06/W07 remain simulation; no null-to-zero or source-reference-to-runtime promotion.

**Result:** code head `2ce1892e8c6f3327bce0e1d1c90be85386e530df`; local source contracts **69/69 PASS**; real disposable FFmpeg/ffprobe renderer acceptance **4/4 PASS**; exact GitHub source readback **9/9 PASS**. The actual synthetic and authorized-local MP4 hashes are `82b827e2156c34c672c9d60f74fcbb31b63658094b018bbfb595ff3b8c9a78e7` and `4dabaf1cfcfb92625c7adc78a7282f1a2bf8b755a0428e370f533b4dfffafb86`. Temporary media was deleted after verification.

**Execution truth:** GitHub Actions runs/statuses are **0/0**. Existing PostgreSQL gates executed W05 **0/11**, W06 **0/16**, W07 **0/10**. TypeScript, build, authenticated HTTP/browser, customer data, connector round trip, publication, deployment and merge are unexecuted. n8n preference/table reads returned transient `-32603`; no row was inserted without duplicate verification.

**Cursor-ready command package (not delivered):** checkout exact SHA `2ce1892e8c6f3327bce0e1d1c90be85386e530df`; run `pnpm test:execution-truth`, `pnpm test:content-video-renderer`, `pnpm test:content-jobs:postgresql`, `pnpm test:payment-simulation`, `pnpm test:payment-simulation:postgresql`, `pnpm test:sector-guidance`, `pnpm test:sector-guidance:postgresql`, `pnpm check`, and `pnpm build`. Reject any report that lacks the exact SHA, executed/passed counts and receipts. Delivery status is `READY_NOT_DELIVERED` because Cursor/Slack identity and credentials are not bound.

**Next:** owner restores Actions job creation; execute the package on the exact code SHA; require all 37 PostgreSQL cases plus authenticated W06/W07 readback before client wiring. Do not deploy or merge.


## W05 command — product data to reviewed local video/export package (2026-10-26)

**Command:** complete the safe local W05 path from authorized product data and images through Arabic script/storyboard, playable video, review and manual export manifest; reuse the existing renderer and do not connect CP-03 or publish.

**Inputs:** PR79 head `cc1ef2f784feac3b6b0c3e92c123de1f7af157a1`; existing `VIDEO_COMPOSE` renderer and execution-truth dictionary; synthetic Arabic product record; two generated local images with distinct permission-evidence references; local FFmpeg/ffprobe.

**Acceptance:** 2–6 unique workspace-confined images; permission evidence required and stored only as hashes; bounded Arabic product name/benefit/CTA; deterministic Arabic script and storyboard; actual MP4/preview/review receipts; exact replay and changed-request conflict; missing permission, duplicate image, non-Arabic copy, outside review and tampering fail closed; export manifest requires exact video-hash review receipt; no network/provider/shell/publication path in the package service.

**Result:** code head `4dc1d6553f0c329a363ea1822cd178c15c97b88d`; new product-package tests **5/5 PASS**; combined dictionary/renderer/package tests **16/16 PASS**; exact GitHub source readback **3/3 PASS**. Disposable product video: 2 seconds, 50,685 bytes, SHA-256 `18f3e274173aa76c017649d2f7abf99f11c239be4c9fd59d8d751b70a3dbdfac`. Script SHA-256 `10fcee70321b24132c209ab649967023b80e1f6b94d8b4325e3534bacaca70bb`; storyboard SHA-256 `e1b0da69d66f2e145e1f95dc6552ed7083f75fabd097a13bba6a2c8ca853b86e`. Temporary media was deleted after verification.

**Execution truth:** the tested review receipt is synthetic local evidence. It proves the manual export-manifest gate and files, not owner authentication, customer media, CP-03 persistence, publication or deployment. Exact code head has zero Actions runs/statuses; PostgreSQL is 0/11; TypeScript, build and browser review are unexecuted. n8n returned transient `-32603`; no duplicate-unsafe row was inserted.

**Cursor-ready command package (not delivered):** checkout exact SHA `4dc1d6553f0c329a363ea1822cd178c15c97b88d`; run `pnpm test:content-product-video-package`, `pnpm test:content-jobs`, `pnpm test:content-jobs:postgresql`, `pnpm check`, and `pnpm build`. Record exact executed/passed counts, PostgreSQL isolation/restart receipts and code SHA. Delivery remains `READY_NOT_DELIVERED` pending bound Cursor/Slack identity and credentials.

**Next:** restore Actions job creation and execute the commands on the exact SHA. Only after all 11 PostgreSQL cases pass may CP-03 lease this renderer; require a server-authenticated owner review receipt before any customer export. Do not deploy or merge.


## W05 command — Arabic captions and local media-rights package (2026-10-26)

**Command:** extend the existing reviewed product-video bundle with synchronized Arabic WebVTT and a tamper-evident local-use rights manifest; bind optional narration to explicit permission evidence and keep CP-03, providers and publication disconnected.

**Inputs:** PR79 base `1342a4fe1398c6804452ac99542c4b34bf56f6b7`; existing product package and `VIDEO_COMPOSE` renderer; two synthetic local images with permission references; one generated local narration case with a separate permission reference; FFmpeg/ffprobe.

**Acceptance:** every package emits Arabic `captions-ar.vtt` and `rights-manifest.json`; permission references are stored only as hashes; rights scope is fixed to `LOCAL_OWNER_REVIEW_ONLY`; narration path and permission evidence must appear together; synthetic/authorized review mode must match execution mode; replay verifies all hashes; caption/rights tampering fails closed; manual export includes both artifacts and remains `NOT_PUBLISHED`; package service has no network/provider/shell/publication path.

**Result:** implementation commit `b0ed3e453a68bc1a117ce23b6abf773b3af74234`; tested source head `2e178e69b7c30af0dd74346565066432e03d6600`; product-package tests **8/8 PASS**; combined execution-truth/renderer/package tests **19/19 PASS**; exact GitHub readback **2/2 PASS**. Disposable receipt: video SHA-256 `18f3e274173aa76c017649d2f7abf99f11c239be4c9fd59d8d751b70a3dbdfac`; captions SHA-256 `6cd81445e132bf4b4b1b9b4acbf30e17b3855b8f5776ef8c1a3bc9bcc9d7b15d`; rights SHA-256 `b0956684f920f979b351bf4b1d16d35d2a3d12ff14a1aadd47b9beae9d547b33`. Temporary media was removed.

**Execution truth:** exact tested source has zero Actions runs/statuses. CP-03 PostgreSQL remains **0/11**; TypeScript, build, authenticated owner review and browser acceptance did not execute. n8n returned transient `-32603`; no duplicate-unsafe row was inserted. No customer media, export, provider call, publication, deployment or merge occurred.

**Cursor-ready command package (not delivered):** checkout exact SHA `2e178e69b7c30af0dd74346565066432e03d6600`; run `pnpm test:content-product-video-package`, `pnpm test:content-jobs`, `pnpm test:content-jobs:postgresql`, `pnpm check`, and `pnpm build`. Record exact SHA, executed/passed counts and PostgreSQL isolation/restart receipts. Delivery stays `READY_NOT_DELIVERED` pending bound identity, credentials and delivery receipt.

**Next:** restore Actions job creation and execute those gates on the exact SHA. Only after all 11 PostgreSQL cases pass may CP-03 lease the package; require server-authenticated owner review before customer export. Do not deploy or merge.


## W05 resumable local review decision receipt — 2026-10-26

**Command:** make the existing W05 review/export boundary resumable and fail closed for approval, requested changes and rejection; do not claim owner authentication, CP-03 connection, export or publication.

**Inputs:** PR79 head `f0f52f120a77b3e73474d40dc64258ac47892023`; existing product package, captions/rights manifest and manual export gate; no new dependency, database, connector or workflow.

**Acceptance:** three fixed decisions with decision-specific fixed reasons; exact package/video/mode binding; raw evidence reference never persisted; explicit disconnected/authenticated-false truth; identical replay without a second receipt; changed terminal decision and receipt tampering fail closed; only approval permits manual local export; change/reject expose fixed next actions and remain not published.

**Result:** code head `e438bc890e7c4b9806e85d627720e5fde7590f49`; package tests **11/11 PASS**; combined execution-truth/renderer/package tests **22/22 PASS**; exact GitHub source readback **2/2 PASS**. Exact code head exposes **0 Actions runs / 0 statuses**.

**Execution truth:** this is a local, disconnected decision receipt with `authenticated=false`; it is not a server-authenticated owner action or customer export. CP-03 PostgreSQL is **0/11 executed**; TypeScript, build and browser acceptance are unexecuted. n8n returned transient `-32603`, so no duplicate-unsafe row was inserted. No dependency, table, customer data, provider call, production write, publication, merge or deployment occurred.

**Cursor-ready command package (not delivered):** checkout exact SHA `e438bc890e7c4b9806e85d627720e5fde7590f49`; run `pnpm test:content-product-video-package`, `pnpm test:content-jobs`, `pnpm test:content-jobs:postgresql`, `pnpm check`, and `pnpm build`. Record exact SHA, executed/passed counts, PostgreSQL isolation/restart receipts and authenticated review identity. Delivery remains `READY_NOT_DELIVERED` pending bound Cursor/Slack identity and credentials.

**Next:** restore Actions job creation and run those gates on the exact code SHA. Only after all 11 CP-03 PostgreSQL cases pass may the durable worker lease this package; require a server-authenticated owner decision before customer export. Do not deploy or merge.


## W05 atomic local export bundle — 2026-10-26

**Command:** materialize the existing reviewed W05 package into one atomic, replay-safe local export directory; do not connect CP-03, export customer media or publish.

**Inputs:** PR79 head `d2a88d72af40d31bbed83be3c3bd3628837d93b5`; existing product package, fixed local review decisions, Arabic captions and rights manifest; local filesystem plus FFmpeg/ffprobe already used by the renderer.

**Acceptance:** exact accepted review required; seven allow-listed files only; no raw review evidence or internal receipts copied; file name/media type/bytes/SHA-256 index; package/video/review hash binding; unique temporary directory and atomic rename; identical replay; source/copy/index tamper detection; partial-directory refusal; copied MP4 ffprobe readback; `NOT_PUBLISHED`; no network/provider/shell path.

**Result:** code head `2055a91fd47d3c4bca9177cf7ca4e641af3d590e`; package tests **14/14 PASS**; combined execution-truth/renderer/package tests **25/25 PASS**; exact GitHub source readback **2/2 PASS**. Disposable bundle: seven files; video SHA-256 `18f3e274173aa76c017649d2f7abf99f11c239be4c9fd59d8d751b70a3dbdfac`; index SHA-256 `3ae7e420a977a6cb2d1a40fe0b53263831c2f1597febde211652b7c9cc93bd31`; review receipt SHA-256 `88f45dec0611911fc1faf1714bc913455cb6df478a94e801bcc503471274c998`; two-second copied MP4 read back by ffprobe.

**Execution truth:** the bundle was generated from synthetic disposable media and deleted after verification. It is not a customer export, connected CP-03 worker, server-authenticated owner action or publication. Exact code head exposes **0 Actions runs / 0 statuses**; PostgreSQL is **0/11 executed**; TypeScript, build and browser acceptance are unexecuted. n8n returned transient `-32603`, so no duplicate-unsafe row was inserted. No dependency, table, provider, customer data, production write, merge or deployment occurred.

**Cursor-ready command package (not delivered):** checkout exact SHA `2055a91fd47d3c4bca9177cf7ca4e641af3d590e`; run `pnpm test:content-product-video-package`, `pnpm test:content-jobs`, `pnpm test:content-jobs:postgresql`, `pnpm check`, and `pnpm build`. Record exact SHA, executed/passed counts, PostgreSQL isolation/restart receipts, authenticated review identity and browser playback. Delivery remains `READY_NOT_DELIVERED` pending bound Cursor/Slack identity and credentials.

**Next:** restore Actions job creation and run those gates on the exact code SHA. Only after all 11 CP-03 PostgreSQL cases pass may the worker create this export; require server-authenticated owner approval and browser review before customer media leaves the authorized workspace. Do not deploy or merge.

## W02 — executable Actions startup-truth gate (2026-10-26)

**Command:** replace repeated wrapper-only “0 runs” observations with a deterministic classifier bound to direct GitHub Actions run/job evidence.

**Inputs:** PR79 head `4ef659c02efe72164b81593268f2cbdf78c95537`; last successful run `38595258397` at `d31893e7183bc9f789b79dfe585328988c7e27ef`; first zero-job startup failure `38696455770` at `45ee012f9b7eb6df43891d5708e187b841f9c04b`; identical **13/13** workflow blobs at that known boundary; exact new push run `40278259032`.

**Acceptance:** fail closed on malformed evidence, head mismatch, duplicate workflow names or reversed chronology; never convert a zero-job `startup_failure` into application/PostgreSQL test truth; validate all workflow definitions.

**Result:** code commit `4ef659c02efe72164b81593268f2cbdf78c95537`; classifier tests **6/6 PASS**; workflow startup validator **13/13 PASS**; exact GitHub readback **3/3 PASS**. Run [40278259032](https://github.com/halavhrb-core/hrb-engine/actions/runs/40278259032) is `BuildFailed/startup_failure` with **0 jobs** and **0 statuses**. Classification: `CONTROL_PLANE_OR_EVENT_REGISTRY_BLOCKER`. PostgreSQL, TypeScript, build and browser gates did not execute. No deploy, merge, production/customer write or connector call occurred.

**Cursor-ready package (not delivered):** checkout exact SHA `4ef659c02efe72164b81593268f2cbdf78c95537`; first record a run with at least one real job after the owner/admin restores GitHub Actions job creation; then run the canonical workflow and preserve job IDs, 11 CP-03 PostgreSQL receipts, TypeScript/build output and authenticated owner/browser evidence. Delivery status remains `READY_NOT_DELIVERED`.

**Next:** owner/admin inspects Actions enablement, billing/quota, action allow-list and event registry. After real jobs are created, rerun this exact SHA and continue W02 before inventory movement or CP-03 connection.

## W03 — complete access/refresh session termination (2026-10-26)

**Command:** close the shared logout gap for REST, the full tRPC app and phase-one onboarding without creating another session engine.

**Inputs:** live PR79 base `7dbc9ed1d516a5caf3a90b9c6f52c47d2255f4a7`; existing server-backed `revokeSession`; canonical access cookie `hrb_session`, refresh cookie `hrb_refresh_token`, legacy cookie `app_session_id`; isolated onboarding cookie mapper.

**Acceptance:** revoke the refresh token when present; clear access, refresh and legacy cookies with correct paths; attempt all clears after any revocation/adapter failure; expose only a non-sensitive truth receipt; keep REST and both tRPC surfaces on one policy; preserve onboarding cookie isolation.

**Result:** code head `cbb544fbaa7c750358934baa63a8a030d83bf60f`; combined session tests **31/31 PASS** (**7/7** new termination policy); exact GitHub source readback **9/9 PASS**. REST, full-app tRPC and onboarding tRPC now call the same termination adapter. Run [40283755834](https://github.com/halavhrb-core/hrb-engine/actions/runs/40283755834) is `BuildFailed/startup_failure`, **0 jobs**, **0 statuses**. TypeScript, build, PostgreSQL revocation and browser acceptance did not execute.

**Cursor-ready package (not delivered):** checkout `cbb544fbaa7c750358934baa63a8a030d83bf60f`; run `pnpm test:onboarding-config`, `pnpm check:onboarding`, `pnpm check`, `pnpm build` and the synthetic PostgreSQL auth/session tests; then prove login → refresh → logout → refresh denied in a browser, recording exact SHA and receipts. Delivery remains `READY_NOT_DELIVERED`.

**Next:** restore real Actions jobs and execute the package above. Do not connect customer data, deploy or merge.



## W04 — فهرس المستهلك والترخيص والاختبار للمكوّنات المباشرة (26 أكتوبر 2026)

- **أمر التنفيذ:** توسيع `asset:inventory` وSBOM القائمين لربط كل اعتماد مباشر بمستهلكه الفعلي ودليل الاختبار والترخيص، من دون تنزيلات أو تحديثات عشوائية.
- **المدخلات:** `package.json`، `pnpm-lock.yaml`، دليل تراخيص `package-lock.json` القائم، ملفات المصدر النشطة، وأوامر `package.json#scripts`.
- **معيار القبول:** سجل ثابت يتضمن الاسم، النوع، النسخة المعلنة والمحلولة، الترخيص، الموضع، الغرض، أثر العميل، المستهلك، الاختبار والبديل؛ مع بقاء القيم المفقودة `NOASSERTION` وعدم مساواة الإعلان بالتثبيت أو التشغيل.
- **نتيجة المحاولة:** التزام الكود `a2418fea4ef60c6cc016643218fc327a93a4b4bc`؛ اختبارات محلية اصطناعية **13/13 PASS**؛ قراءة GitHub المطابقة **6/6 PASS**. الرأس الدقيق أظهر **0 تشغيل Actions و0 حالة** وقت الفحص، لذلك لم ينفذ الجرد الكامل أو `pnpm audit` ولم تُثبت أعداد مكوّنات المستودع الفعلية.
- **الحاجز:** GitHub Actions لا ينشئ وظائف فعلية؛ قبول التثبيت المجمد، الجرد الكامل، تدقيق الثغرات، TypeScript والبناء غير منفذ.
- **الخطوة التالية:** استعادة إنشاء وظائف Actions ثم تشغيل `pnpm test:asset-inventory` و`pnpm asset:inventory` و`pnpm audit --prod --audit-level=high` على SHA الدقيق؛ مراجعة صفوف `UNPROVEN` و`NOASSERTION` قبل أي قرار إزالة أو استبدال.
- **قيمة العميل:** يمنع ترقية «حزمة معلنة» إلى ادعاء «مثبتة/مستخدمة/مختبرة»، ويجعل الاعتمادات غير المثبتة قابلة للمراجعة بلا حذف أو ترقية عشوائية.
- **التسليم:** GitHub محفوظ؛ n8n غير مسجل بسبب `-32603`؛ Cursor/Slack `READY_NOT_DELIVERED`. لا نشر ولا دمج ولا بيانات عميل.


## W04 — إيصال فهرس المكوّنات المرتبط برأس المصدر (26 أكتوبر 2026)

- **أمر التنفيذ:** تحويل فهرس W04 من جزء داخلي في جرد الأصول إلى أثر مستقل قابل للتحقق، مع مدقق يفشل عند اختلاف SHA أو تناقض الأدلة والحسابات.
- **المدخلات:** مولّد `asset:inventory` القائم، فهرس المستهلكين، SBOM، SHA المصدر ووقت التوليد المحدد.
- **معيار القبول:** ملف `component-consumer-index.json` مستقل، وإيصال تحقق يحوي SHA-256 ويربط المصدر، ويفشل مغلقًا عند التلاعب أو ترقية حالة بلا دليل، مع رفع الملفين في CI القائم.
- **نتيجة المحاولة:** التزام الكود `be42ab9d19904c3b6f6d3b4fe5a9a6034a3532eb`؛ اختبارات محلية اصطناعية **20/20 PASS**؛ مدقق Workflows **14/14 PASS**؛ قراءة GitHub **6/6 PASS**. الرأس الدقيق أظهر **0 تشغيل Actions و0 حالة** وقت الفحص.
- **حدود الإيصال:** PASS يثبت بنية التقرير وربطه بالمصدر واتساقه الداخلي فقط؛ لا يثبت التثبيت أو التشغيل أو الأمان أو الأداء أو الإنتاج.
- **الحاجز:** وظائف Actions لا تُنشأ، ولذلك لم تتولد آثار المستودع الكامل ولم تُقَس الأعداد الفعلية ولم ينفذ التدقيق أو البناء.
- **الخطوة التالية:** استعادة Actions وتشغيل مهمة الجرد على SHA الدقيق؛ عدم قبول التقرير إلا بإيصال PASS مطابق، ثم مراجعة تحذيرات `UNPROVEN` و`NOASSERTION`.
- **قيمة العميل:** يمنع اعتماد تقرير مكونات من رأس آخر أو تقرير حُرّفت حساباته، ويجعل قرار الاحتفاظ أو الاستبدال قابلًا للتدقيق.
- **التسليم:** GitHub محفوظ؛ n8n غير مسجل بسبب `-32603`؛ Cursor/Slack `READY_NOT_DELIVERED`. لا نشر ولا دمج.


## W05 — قرار مراجعة خادمي للتصدير المحلي (26 أكتوبر 2026)

- **أمر التنفيذ:** إغلاق فجوة `authenticated=false` في إيصال المراجعة المحلي عبر قرار مالك مشتق خادميًا، من دون منح إذن النشر أو تشغيل مزود خارجي.
- **المدخلات:** رأس PR79 `4df1299eed9103ed49ec659072132221b4b5a533`، قرارات المراجعة المحلية الثابتة، جداول `content_jobs` و`content_job_events` القائمة، وإجراء `platformOwnerProcedure` القائم.
- **معيار القبول:** هوية الفاعل من سياق الخادم فقط؛ ربط تجزئات الحزمة والفيديو والإيصال؛ حدث واحد غير قابل للتكرار تحت ست محاولات متزامنة؛ إعادة مطابقة فقط؛ رفض قرار مختلف أو مؤسسة أخرى؛ بقاء المهمة `REVIEW_REQUIRED/REVIEW` وحقول إذن النشر فارغة؛ `NOT_PUBLISHED` دائمًا.
- **نتيجة المحاولة:** التزام الكود `02574e7e8cb397525008939ff160db4198e341bc`؛ اختبارات محلية اصطناعية **22/22 PASS** (14 للحزمة القائمة + 8 جديدة)؛ قراءة GitHub مطابقة **8/8 PASS**. أضيفت أربع حالات PostgreSQL معزولة لكنها **0/4 منفذة**. الرأس الدقيق أظهر **0 تشغيل Actions و0 حالة**.
- **حدود الإيصال:** النجاح المحلي يثبت سياسة القرار وبنية المسار فقط؛ لا يثبت تنفيذ PostgreSQL أو TypeScript أو البناء أو جلسة مالك حقيقية أو HTTP/متصفح أو تصدير عميل.
- **الحاجز:** GitHub Actions لا ينشئ وظائف، وn8n يعيد `-32603`؛ لذلك لم تُسجل نتيجة جدول مكررة المخاطر. Cursor/Slack `READY_NOT_DELIVERED`.
- **الخطوة التالية:** استعادة وظائف Actions ثم تشغيل `pnpm test:content-video-renderer` و`pnpm test:content-jobs:postgresql` و`pnpm check` و`pnpm build` على SHA الدقيق، ثم إثبات قرار مالك مصادق وقراءة معزولة عبر HTTP/المتصفح قبل أي تصدير أو `PUBLISH_DRAFT`.
- **قيمة العميل:** يمنع النص الحر أو هوية غير موثقة من تحويل فيديو إلى حالة جاهزة للتسليم، ويجعل قرار المالك قابلًا للاستئناف والتدقيق دون فتح النشر.
- **التسليم:** GitHub محفوظ؛ لا نشر ولا دمج ولا بيانات عميل ولا مزود خارجي ولا تصدير فعلي.


## W05 — ربط قرار المالك الخادمي بحزمة التصدير المحلي (26 أكتوبر 2026)

- **أمر التنفيذ:** منع تصدير حزمة `AUTHORIZED_LOCAL` اعتمادًا على إيصال محلي غير مصادق وحده، وربطها بقرار المالك المسجل خادميًا دون فتح النشر.
- **المدخلات:** رأس PR79 `6b17bb588495d92d82b8719ed0878bc033966bdd`، إيصال المراجعة المحلي V2، إيصال `HRB_SERVER_LOCAL_EXPORT_REVIEW_RECEIPT_V1`، وحزمة الفيديو المحلية القائمة.
- **معيار القبول:** تطابق تجزئات الحزمة والفيديو وملف المراجعة الفعلي؛ قرار `APPROVE_LOCAL_EXPORT / CONTENT_RIGHTS_VERIFIED` فقط؛ هوية وقرار محفوظان كتجزئات؛ زمن خادمي غير أقدم من المراجعة؛ رفض الإيصال المفقود أو المشوه أو المختلف؛ بقاء `NOT_PUBLISHED`.
- **نتيجة المحاولة:** التزام الكود `1a6dc63530a9be1798c902448d6a15e43589c71c`؛ اختبارات محلية اصطناعية/هيكلية **24/24 PASS**؛ قراءة GitHub **2/2 PASS**. التصدير المصرح يسجل `authenticated=true` وتجزئة الإيصال الخادمي، بينما المحاكاة تبقى `authenticated=false`.
- **حدود الإيصال:** الاختبارات المحلية أنشأت إيصالًا خادميًا اصطناعيًا؛ لا تثبت جلسة مالك أو HTTP أو حدث PostgreSQL منفذ. حالات PostgreSQL الحالية **0/4 منفذة**، والرأس الدقيق يعرض **0 تشغيل Actions و0 حالة**.
- **الحاجز:** GitHub Actions لا ينشئ وظائف؛ TypeScript والبناء وPostgreSQL ورحلة المتصفح غير منفذة. n8n يعيد `-32603`، وCursor/Slack `READY_NOT_DELIVERED`.
- **الخطوة التالية:** استعادة وظائف Actions ثم تشغيل بوابات الفيديو وPostgreSQL وTypeScript والبناء على SHA الدقيق، وبعدها اختبار المسار المتكامل: جلسة مالك مصادق → قرار خادمي → قراءة الإيصال → تصدير محلي معزول.
- **قيمة العميل:** لا يمكن لحزمة عميل مأذونة أن تصبح جاهزة للتسليم بإيصال محلي حر فقط؛ يجب أن تطابق قرار المالك الخادمي نفس الملفات حرفيًا.
- **التسليم:** GitHub محفوظ؛ لا نشر ولا دمج ولا بيانات عميل ولا مزود ولا تصدير خارجي.
