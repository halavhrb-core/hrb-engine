# جرد مصنع خدمات HRB ENGINE

تاريخ الجرد: 2026-08-03. هذا التقرير يصف ما يثبته الكود والاختبارات فقط؛ ولا يعد وجود شاشة أو وثيقة دليلًا على اتصال خارجي عامل.

## نتيجة الجرد

| المجال               | التصنيف قبل هذه الدفعة         | الدليل/الفجوة                                                                                                                                              |
| -------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Service Catalog      | موثق فقط                       | كانت حالات القدرات في وثيقة التمكين، دون عقد تنفيذي موحد.                                                                                                  |
| Provider Registry    | موجود جزئيًا                   | سجل AI خاص بـ tenant ثابت، واستدعاءات النواة مرتبطة بمزود مضمّن؛ لا fallback موحد لكل أنواع المزودات.                                                      |
| AI Orchestrator      | موجود جزئيًا                   | توجد routes واستدعاء LLM، لكن لا Responses API adapter ولا policy/approval/structured-output gate مكتمل. يحتاج مفتاحًا واشتراكًا خارجيًا للاختبار الحقيقي. |
| Workflow Runtime     | موثق فقط / يحتاج بنية خادم     | Temporal وNATS وRedis وn8n غير مركبة كـ runtime مثبت.                                                                                                      |
| Asset/Storage        | موجود جزئيًا                   | helper خاص بـ Forge؛ لا عزل tenant أو lifecycle للفحص والحجر. يحتاج S3/MinIO وخادم فحص.                                                                    |
| Documents وOCR       | غير موجود / يحتاج بنية خادم    | بعض مكتبات XLSX/PDF للواجهة فقط؛ Gotenberg وLibreOffice وQPDF وClamAV وPaddleOCR وDocling غير مركبة.                                                       |
| Image                | موجود جزئيًا                   | استدعاء مضمّن موجود، دون registry عام أو Brand Kit/provenance. يحتاج اشتراك مزود.                                                                          |
| Video/Audio          | موجود جزئيًا / يحتاج بنية خادم | transcription helper فقط؛ FFmpeg/Remotion/worker غير مثبتة. التوليد السحابي يحتاج اشتراكًا.                                                                |
| Fonts/Templates      | غير موجود                      | لا registry للإصدارات والتراخيص والمراجعة.                                                                                                                 |
| Barcode/QR           | موجود جزئيًا                   | واجهة scanner موجودة؛ لا خدمة إصدار/إبطال/تدقيق. GS1 الرسمي يحتاج تخصيصًا خارجيًا.                                                                         |
| Maps/GPS             | موجود جزئيًا                   | مكونات وخدمة خرائط موجودة؛ لا PostGIS أو ingestion/geofence adapter. Google Maps يحتاج مشروعًا وفوترة.                                                     |
| Translation          | غير موجود                      | لا adapter أو ذاكرة ترجمة أو glossary. المزود السحابي يحتاج اشتراكًا.                                                                                      |
| Communication        | موجود جزئيًا                   | notification helper؛ لا adapters موحدة أو outbox/opt-in. Email/WhatsApp/SMS تحتاج حسابات خارجية.                                                           |
| Media/Landing Pages  | موجود جزئيًا                   | صفحات UI موجودة، لكن لا نشر رسمي، calendar، safe block schema، approvals أو rollback. الموصلات تحتاج اشتراكات.                                             |
| Operations           | موثق جزئيًا / يحتاج بنية خادم  | `operations/README.md` موجود؛ الملفات التشغيلية المطلوبة وbackup/restore verification غير مكتملة.                                                          |
| RBAC/Audit/Jobs/Cost | موجود جزئيًا                   | جداول ومسارات متفرقة؛ لا عقد مصنع خدمات موحد ولا اختبارات عزل شاملة.                                                                                       |

## ما نُفذ في الدفعة الأولى

- عقد حالات الخدمة السبعة وأنواع المزودات، مع Service Catalog يفصل إعداد كل tenant ولا يعرض الخدمة `ENABLED` قبل استيفاء الاشتراك والموصل والمزود.
- Provider Registry مستقل عن المزود، مع health check وfallback مرتب، timeout، retry، circuit breaker، idempotency، usage/cost ledger وaudit metadata بلا أسرار.
- migration أولية للسجل، تفعيل tenant، المزودات عبر `secret_ref` فقط، الاستهلاك، وطلبات الاشتراك.
- اختبارات وحدة للعزل، أولوية المنع، fallback، circuit opening، احتساب التكلفة، وidempotency باستخدام test doubles فقط.

## Backlog حسب الاعتماديات

1. **P0:** repositories مبنية على قاعدة البيانات للعقود الحالية، RBAC/approval gate، immutable audit، quotas، وjob state machine مع recovery.
2. **P0:** S3/MinIO adapter بعزل tenant وsigned URLs وquarantine، ثم ClamAV gate.
3. **P0 (بنية):** NATS JetStream للأحداث وTemporal adapter للعمليات الحرجة وRedis للأقفال والحدود؛ إبقاء n8n للتكامل منخفض المخاطر.
4. **P1:** OpenAI Responses adapter مع JSON Schema/tool allowlist/redaction/approval، بعد توفير secret reference وسياسة خروج البيانات.
5. **P1:** Document/OCR pipeline، ثم template/font registries وBarcode/QR.
6. **P1:** translation/maps/communications adapters مع Subscription Requirement لكل tenant قبل التفعيل.
7. **P2:** image/video/audio workers، media publishing، وlanding-page renderer الآمن.
8. **مستمر:** contract/integration/security/tenant tests، observability، runbooks، backup/restore، وعمليات doctor.

## المخاطر والحدود

- المشروع الحالي يستخدم MySQL/Drizzle بينما الهدف النهائي يحدد PostgreSQL/PostGIS؛ لا يجوز تشغيل migration هذه على الإنتاج قبل قرار وترحيل موثقين.
- السجل الحالي in-process هو نواة domain مختبرة، وليس ادعاء دوام أو جاهزية موزعة؛ الخطوة التالية repository PostgreSQL/MySQL انتقالي بمعاملات وقيود tenant.
- لا اتصال حقيقي بمزود، ولا سر، ولا تغيير خادم في هذه الدفعة.
- الاختبارات القديمة المعتمدة على قاعدة بيانات تفشل في بيئة العمل عند غياب `DATABASE_URL`، وهي فجوة بيئية سابقة لهذه الدفعة.

## الدفعة الثانية: Jobs وAudit وربط بوابات التنفيذ

- أضيف Job Engine بحالات موافقة وانتظار وتشغيل ونجاح وفشل وإلغاء، مع transitions مقيدة، حد محاولات، recovery من الفشل، idempotency وعزل tenant عبر عقد repository قابل للاستبدال.
- أضيف Audit Trail متسلسل بـ SHA-256 لكل tenant مع فحص سلامة السلسلة؛ `MemoryAuditRepository` و`MemoryJobRepository` مخصصان للاختبار والتطوير فقط وليسا persistence إنتاجيًا.
- أضيف Service Factory يرفض الخدمة غير المفعلة، ويفرض الصلاحية والحصة، وينشئ مهمة تنتظر الموافقة عند الحاجة، ويسجل قرارات السماح والمنع.
- عولجت فجوات Provider Registry: timeout فعلي حتى إذا تجاهل adapter إشارة الإلغاء، fallback عند فشل health check، ومنع التنفيذ المتزامن المكرر لنفس idempotency key.
- أضيفت migration `0004_service_jobs_audit.sql` بعزل ومفاتيح فريدة للمهمة والتدقيق. تطبيقها يحتاج قاعدة اختبار وقرار قاعدة البيانات، ولا يحتاج اشتراكًا أو سرًا.
- الخطر المتبقي: يجب أن يطبق repository الإنتاجي إنشاء idempotency والتسلسل التدقيقي داخل transaction وقيد فريد؛ كما يجب اشتقاق permissions من جلسة موثوقة لا من payload العميل.
