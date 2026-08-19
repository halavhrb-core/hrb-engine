# HRB Launch Gate Matrix — 2026-08-20

## قاعدة التنفيذ

> لا يكفي وجود الكود أو متغير البيئة لإعلان بوابة نجاح. لا تتحول البوابة إلى **PASS** إلا بدليل تنفيذي صالح على الإصدار المنشور نفسه. ولا يُنشأ اعتماد خارجي، ولا تُدوّر قيمة سرية، ولا تُعدّل قاعدة الإنتاج أو DNS أو الجدار الناري، إلا بعد تحديد البيئة الصحيحة واعتماد التغيير المقصود.

## تصنيف أمر الإطلاق

| مجموعة العمل | الحالة المبدئية المثبتة | طريقة التنفيذ | شرط الانتقال |
|---|---|---|---|
| Canonical SHA وn8n | SHA `0a0b6e6d` في GitHub؛ النشر الحي غير مثبت | فحص Read-only ثم نشر كنسي منفصل | `deployed SHA == canonical SHA` |
| Microsoft OAuth | مسار الكود موجود؛ السر الحي غير متاح للتحقق | فحص presence/redirect/config فقط | Client Secret صحيح محفوظ في القناة الآمنة واختبار interactive |
| Google Maps Server | كود direct server key موجود؛ حالة المفتاح/billing غير مثبتة هنا | فحص المشروع والمفتاح وAPI/Billing دون كشف المفتاح | Geocoding server smoke test |
| S3/MinIO | طبقة S3-compatible موجودة؛ الخمسة متغيرات لا تفحص بالقيم | فحص presence ثم smoke test حي مع حذف الكائن | upload/read/delete على live release |
| Audit append-only | hash chain موجود؛ منع UPDATE/DELETE على مستوى DB غير موجود بعد | Migration additive + اختبار disposable + Schema Gate | رفض UPDATE/DELETE وقبول INSERT |
| NATS | لا دليل وظيفي حالي | فحص الخدمة وموضوع اختبار معزول | publish/consume حي |
| HTTPS/DNS/UFW/fail2ban | لم يثبت ربط الدومين أو سياسة المنافذ | فحص Read-only للـDNS والخدمة أولًا | HTTPS 200 وفحص منافذ خارجي |
| Prometheus/Grafana/Loki | غير مثبت | تصميم/تثبيت بعد اعتماد الخادم وموارد التشغيل | metrics/log query حي |
| SMTP/OTP/MFA | أجزاء مصادقة موجودة؛ مزود البريد وMFA الحي غير مثبتين | فحص إعدادات presence واختبارات محلية ثم اختبار حي مصرح | OTP وMFA E2E |
| ZATCA/Payment/WhatsApp/Nafath/TGA | تكاملات أو مزودات خارجية؛ لا اعتماد صالح مفترض | تهيئة readiness فقط، دون اتصال أو رسائل أو معاملات حقيقية | sandbox/provider approval لكل بوابة |
| العقود والتأمين وPDPL | تحتاج مراجعة قانونية/تأمينية مستقلة قبل الاعتماد التشغيلي | إعداد مسودات أدلة وخرائط امتثال | مراجعة واعتماد متخصص |
| Owner provisioning | السكربت الكنسي موجود؛ لا كتابة إنتاجية في هذه المرحلة | فحص مدخلات السكربت ومكانه، ثم تشغيل كنسي بعد النشر | owner/tenant/session/audit evidence |
| CI/CD/backup/DR | اختبارات محلية وbackup/restore موجودة؛ لا تشغيل تلقائي حي مثبت | استرداد الموجود وإصلاح الفجوات ثم اختبار disposable | pipeline + restore + DR simulation |

## الترتيب الإلزامي

1. **Read-only baseline:** بيئة الإنتاج، الأسرار بصيغة presence فقط، n8n، DNS، الخدمات، ومحددات الحسابات الخارجية.
2. **الضمانات المحلية:** append-only audit، Schema Gate، اختبارات التكامل، التوثيق، والحدود الصريحة للذكاء الاصطناعي.
3. **التغييرات الخاضعة للموافقة:** نشر SHA، ترحيلات الإنتاج، حقن الأسرار، تعديل DNS/HTTPS والجدار الناري، وتفعيل الخدمات أو الاتصالات الخارجية.
4. **قبول المالك:** بعد إثبات النشر ووجود Tenant الإنتاج والمصادقة وسجل التدقيق.
5. **البيانات الحقيقية:** فقط بعد اكتمال قائمة القبول، مع بقاء مسار إدخال البيانات تحت عقد القطاع وHuman Approval.

## صيغ نجاح لا تقبل التخمين

| البوابة | دليل القبول المطلوب |
|---|---|
| SHA_GATE | canonical SHA من GitHub = SHA المنشور = release/bundle identifier |
| Microsoft interactive | Login → Microsoft → callback → HRB session → tenant dashboard |
| Maps | طلب Geocoding من الخادم يعيد نتيجة بنجاح، لا مجرد وجود متغير |
| S3 | PUT ثم GET ثم DELETE على bucket المحدد من الإصدار الحي |
| Audit | INSERT مقبول؛ UPDATE وDELETE مرفوضان في قاعدة البيانات |
| NATS | publish ثم consume على موضوع اختبار معزول، مع correlation ID |
| Owner | `ferad@halavhrb.com` فقط؛ role/tenant/session/audit كلّها مثبتة |
| Public deployment | DNS/HTTPS/HTTP 200 وbundle SHA حي مطابق |

## القيود الثابتة

* لا تنشأ مفاتيح Google أو Microsoft أو SMTP أو الدفع أو الرسائل من التخمين.
* لا تعرض أو تسجل قيمة سرية في Git أو مستند أو مخرجات تنفيذ.
* لا تغيّر Browser Maps Key صالحًا أو Client ID أو Tenant ID من دون دليل تعارض صريح.
* لا تنشر أو تهاجر أو تنشئ Tenant أو حساب مالك قبل اعتماد تنفيذ إنتاجي منفصل.
* لا ترسل رسالة، أو فاتورة، أو إشعار WhatsApp/SMS، أو طلبًا لجهة حكومية خارج بيئة sandbox أو موافقة تنفيذية صريحة.
* لا تدخل بيانات عميل حقيقية قبل قبول البوابات كافة.
