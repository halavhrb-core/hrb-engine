# HRB ENGINE — Engineering Service Enablement Backlog

> المستودع: `halavhrb-core/hrb-engine`  
> الفرع: `hrb-phase3-orchestration`  
> خط الأساس: `b74b42d1305a161e248313491d9b7c219fecd2a6`  
> الحالة: متطلبات تنفيذ، وليست ادعاءً بأن الخدمات مثبّتة أو مفعّلة.

## 1. القاعدة الملزمة

كل قدرة في HRB تُسجل في Capability Registry بالحالات التالية:

- `available`: الكود موجود واجتاز الاختبار.
- `configured`: الإعداد والمفاتيح مكتملة.
- `enabled`: مفعلة لمؤسسة محددة.
- `approval_required`: التنفيذ الخارجي ينتظر موافقة.
- `subscription_required`: يحتاج اشتراك مزود خارجي.
- `blocked`: منع نظامي أو أمني.
- `degraded`: يعمل ببديل محدود.

كل مهمة خارجية يجب أن تحمل: `tenant_id`، طالب الإجراء، الصلاحية، الموافقة عند الحاجة، مفتاح idempotency، سجل تدقيق، تكلفة، ونتيجة قابلة للاسترجاع.

## 2. البنية الهندسية التي يجب تركيبها أولًا — P0

| المكوّن | النظام/المكتبة المقترحة | الاستخدام | المطلوب من المالك |
|---|---|---|---|
| تشغيل الحاويات | Docker Engine + Compose v2 | تشغيل موحد قابل لإعادة البناء | خادم Linux وصلاحية تثبيت |
| قاعدة الأعمال | PostgreSQL 16+ | المصدر المرجعي للبيانات | مساحة ونسخ احتياطي |
| بيانات المكان | PostGIS | مواقع، مناطق خدمة، Geofence، استعلامات مكانية | لا شيء إضافي |
| البحث الدلالي | `pgvector` داخل PostgreSQL | معرفة المؤسسة والبحث في المستندات | تحديد سياسة استخدام بيانات AI |
| التخزين الكائني | MinIO داخلي أو S3-compatible | صور، فيديو، PDF، Excel، مرفقات | مساحة تخزين ومدة احتفاظ |
| الرسائل والأحداث | NATS JetStream | أحداث الأعمال والتكاملات | اعتماد بقائه كناقل الأحداث |
| التنفيذ طويل المدة | Temporal | رحلات أعمال لا تضيع عند إعادة التشغيل: موافقات، مستندات، حملات، استيراد | موارد تشغيل منفصلة |
| الأتمتة المرئية | n8n | تكاملات منخفضة المخاطر وسير عمل قابل للتصدير | بيانات دخول n8n؛ لا توضع في Git |
| ذاكرة مؤقتة/حدود | Redis | Rate limit، locks، cache، jobs القصيرة | موارد تشغيل |
| الأسرار | OpenBao | حفظ المفاتيح والتدوير والصلاحيات | مفاتيح الاسترداد خارج Git |
| مراقبة موحدة | OpenTelemetry Collector + Prometheus + Grafana + Loki | traces، metrics، logs، تنبيه الأعطال والتكلفة | بريد/قناة استقبال التنبيهات |
| فحص الملفات | ClamAV | فحص كل ملف قبل OCR أو التحويل أو العرض | لا شيء |
| بوابة الدخول | Caddy | TLS، reverse proxy، حدود الرفع | الدومين عند مرحلة النشر فقط |

**قرار معماري:** NATS للأحداث، Temporal للعمليات المضمونة طويلة المدة، وn8n للموصلات والأتمتة القابلة للإدارة. لا يُستخدم n8n كقاعدة بيانات أو كمحرك محاسبي.

## 3. محرك الذكاء والمحادثة — P0/P1

### ما يركب في الكود

- OpenAI Responses API مع tool calling وstructured outputs.
- Provider Adapter لمنع ربط النواة بمزود واحد.
- Model Router يختار النموذج وفق المهمة والحساسية والتكلفة.
- Prompt/Policy Registry بإصدارات، وليس نصوصًا مبعثرة.
- Retrieval فوق `pgvector` مع عزل `tenant_id`.
- Evaluation harness لاختبار الدقة، الهلوسة، العربية، الصلاحيات والتكلفة.
- PII redaction قبل إرسال محتوى للمزود عندما تقتضي السياسة.
- Human approval gate قبل الإرسال والنشر والدفع والتعديل المالي.
- Usage ledger يسجل tokens، الصور، الفيديو، التكلفة والمؤسسة المستهلكة.

### ما يجب توفيره

- حساب وفوترة API منفصلان عن اشتراك ChatGPT.
- مفتاح API يحفظ في OpenBao ولا يرسل في المحادثة ولا Git.
- سقف مالي يومي وشهري لكل مؤسسة.
- قرار: هل يسمح بخروج بيانات العميل إلى مزود AI، وما أنواع البيانات الممنوعة.
- مزود احتياطي اختياري ومفتاح مستقل له.

## 4. محرك المستندات وPDF وOffice — P1

| القدرة | ما يركب |
|---|---|
| إنشاء DOCX | `python-docx` |
| إنشاء/قراءة XLSX | `openpyxl` للخلفية و`ExcelJS` عند الحاجة في TypeScript |
| قراءة/تعديل PDF | `pypdf` + `pdfplumber` |
| إنشاء PDF عربي دقيق | `WeasyPrint` أو `ReportLab` مع خطوط عربية مضمنة |
| تحويل Office/HTML إلى PDF | خدمة Gotenberg مع LibreOffice وChromium |
| دمج/تقسيم/تشفير PDF | QPDF عبر خدمة التحويل |
| OCR عربي/إنجليزي | PaddleOCR؛ Tesseract بديل خفيف |
| فهم تخطيط المستند | Docling كعامل استخراج معزول |
| توقيع وختم | خدمة توقيع إلكتروني عبر Adapter؛ لا يُبنى توقيع قانوني زائف داخليًا |
| معاينة آمنة | تحويل داخل sandbox بدون شبكة، وتعطيل macros والروابط الخارجية |

### ما يجب توفيره

- الخطوط المرخصة وهوية HRB وهوية كل مؤسسة.
- أنواع الوثائق المطلوب دعمها أولًا وعينات حقيقية منزوعة الأسرار.
- سياسة الاحتفاظ والحذف وحجم الملف الأقصى.
- شهادة توقيع أو اشتراك مزود توقيع عندما يُطلب توقيع معتمد.
- مفتاح تشفير رئيسي عبر OpenBao.

## 5. الصور والألوان والهوية — P1

### ما يركب

- Image Provider Adapter لتوليد وتحرير الصور.
- `Sharp/libvips` لتغيير المقاسات والضغط والقص وWebP/AVIF.
- `OpenColorIO` عند الحاجة لإدارة الألوان الاحترافية.
- Brand Kit service: ألوان، خطوط، شعار، مناطق أمان، مقاسات وقواعد منع.
- Moderation + provenance metadata + سجل النص/النموذج/المستخدم.
- تخزين الأصل والنسخ المشتقة في object storage مع checksums.

### ما يجب توفيره

- شعارات SVG/PNG الأصلية وحقوق استخدامها.
- الألوان والخطوط المرخصة.
- مفتاح مزود توليد الصور وحدود الميزانية.
- سياسة السماح بالوجوه والأشخاص والعلامات التجارية.

## 6. الفيديو والصوت — P1/P2

### ما يركب

- FFmpeg للترميز، القص، الدمج، الصوت، subtitles وHLS.
- Remotion لتوليد فيديوهات برمجية من بيانات المنتجات والقوالب المعتمدة.
- Speech-to-Text وText-to-Speech عبر Provider Adapters.
- Whisper محلي اختياري للنسخ غير الحساس للتكلفة، بعد قياس موارد GPU/CPU.
- خدمة jobs منفصلة بحدود CPU/GPU ووقت وحجم.
- فحص حقوق الوسائط، watermark، captions عربية، ومراجعة قبل النشر.

### ما يجب توفيره

- مزود فيديو/صوت ومفتاح API إذا أُريد التوليد السحابي.
- أصوات مرخصة أو موافقات أصحاب الأصوات.
- موسيقى ومواد مرخصة.
- GPU اختياري للتوليد/النسخ المحلي.
- حدود مدة ودقة الفيديو والتكلفة.

## 7. Barcode وQR وGS1 — P1

### ما يركب

- `ZXing-C++` أو `zxing-js` للقراءة من الويب والجوال.
- `bwip-js` للتوليد والطباعة.
- دعم Code 128، EAN-13، Data Matrix، QR وGS1 Digital Link.
- Label service يربط الرمز بمنتج/طرد/رحلة/أصل/مستند دون وضع بيانات حساسة داخل QR.
- Print service يدعم PDF وZPL للطابعات الحرارية.
- checksum، uniqueness، reprint audit، وإبطال الروابط المؤقتة.

### ما يجب توفيره

- بادئة GS1 وGTIN الرسمية إذا كانت الرموز للبيع بالتجزئة؛ HRB لا يخترع GTIN تجاريًا.
- موديلات الطابعات، DPI، ومقاسات الملصقات.
- قرار نوع الرمز لكل استخدام.
- قارئ باركود/كاميرا للاختبار الفعلي.

## 8. الخرائط وGPS والعناوين — P1

### ما يركب

- Provider Adapter للخرائط.
- Google Maps JavaScript/Places للواجهة.
- Routes API للمسارات وETA والمصفوفات.
- Address Validation/Geocoding للتحقق من العنوان.
- PostGIS للحفظ والتحليل الداخلي.
- OSRM أو Valhalla خيار لاحق لتحسين مسارات ذاتي الاستضافة.
- GPS ingestion API بتوقيع الجهاز، timestamps، anti-replay وخرائط retention.
- Geofence engine، route deviation، stop detection، ورابط تتبع مؤقت.
- دعم العنوان الوطني السعودي كتكامل مستقل عند توفر واجهة مصرح بها.

### ما يجب توفيره

- مشروع Google Cloud مع Billing.
- مفاتيح منفصلة: Browser key مقيد بالدومين وServer key مقيد بالخادم/API.
- تفعيل APIs المطلوبة فقط وحدود يومية.
- عقد أو بروتوكول مزود أجهزة GPS: HTTPS/MQTT، نموذج payload، device IDs.
- موافقة واضحة على تتبع الموظفين/السائقين وسياسة الاحتفاظ.
- حساب رسمي لأي ربط سعودي؛ لا تستخدم بيانات دخول شخصية داخل الكود.

## 9. التواصل — P1

### ما يركب

- WhatsApp Business Cloud API Adapter.
- Email Adapter: Microsoft Graph و/أو SMTP transaction provider.
- SMS Adapter مع مزود مرخص في السعودية.
- Web push عبر Web Push/VAPID، وmobile push عبر FCM/APNs عند وجود تطبيق.
- Conversation inbox موحد، templates، opt-in/opt-out، delivery receipts وSLA.
- Outbox pattern لمنع تكرار الرسالة، وwebhook signature verification.
- Approval gate للحملات والإرسال الجماعي.

### ما يجب توفيره

- Meta Business Portfolio موثق، WhatsApp Business Account، رقم غير مستخدم في تطبيق آخر، access token دائم آمن، وWebhook verification secret.
- قوالب WhatsApp معتمدة للحالات التي تتطلب template.
- نطاق بريد موثق وسجلات SPF/DKIM/DMARC.
- حساب SMS وSender ID معتمد.
- حسابات Apple/Google عند تفعيل إشعارات التطبيقات.
- نصوص الموافقة والانسحاب وسياسة ساعات الإرسال.

## 10. الترجمة واللغة العربية — P1

### ما يركب

- Translation Provider Adapter مع glossary وtranslation memory.
- كشف اللغة، RTL/LTR، أرقام وتواريخ وعملات حسب `ar-SA`.
- ICU MessageFormat للرسائل متعددة الصيغ.
- Quality checks للأسماء والأرقام والحقول القانونية.
- OCR عربي واختبارات خطوط وتقطيع واتجاه داخل PDF/Excel والصور والفيديو.

### ما يجب توفيره

- قاموس مصطلحات HRB والقطاعات والأسماء الرسمية.
- لغات الإطلاق وترتيبها.
- مزود ترجمة اختياري للمستندات الكبيرة.
- عينات عربية/إنجليزية معتمدة لاختبار الجودة.

## 11. صفحات الهبوط والنماذج والروابط — P1/P2

### ما يركب

- Page schema versioned، وليس تخزين HTML حر.
- Renderer داخل تطبيق HRB مع مكونات مسموحة فقط.
- Form engine بvalidation، consent، anti-spam وfile scan.
- Slug/domain service، short links، QR، UTM وconversion events.
- Static publishing إلى object storage/CDN بعد الموافقة.
- CSP قوية، sanitization، rate limit ومنع scripts المخصصة افتراضيًا.
- A/B testing وrollback وإصدارات منشورة.

### ما يجب توفيره

- الدومين أو subdomain عند النشر.
- DNS access لا يستخدم إلا بعد موافقة مرحلة النشر.
- هوية المؤسسة، سياسة الخصوصية، نص الموافقة وبيانات التواصل.
- حساب analytics/ads فقط إذا أراد العميل الربط.

## 12. إدارة الميديا والنشر — P2

### ما يركب

- Social Provider Adapters لكل قناة، لا scraping ولا كلمات مرور.
- Content calendar، asset library، campaign، approval، scheduling وretry.
- ربط المنشور بالعرض والمنتج وصفحة الهبوط والمبيعات.
- Webhook ingestion للمؤشرات والتعليقات حيث تسمح الواجهات.
- UTM attribution، cost ledger، archive وحقوق الاستخدام.

### ما يجب توفيره

- حسابات أعمال وApps معتمدة لكل منصة.
- OAuth tokens عبر OpenBao.
- صلاحيات النشر والتحليلات.
- هوية ومكتبة أصول مرخصة.
- ميزانية الحملات، وحدود الموافقات ومن يملك زر النشر.

## 13. قواعد البيانات والاستيراد — P0/P1

### ما يركب

- Canonical Data Model مشترك مع sector extensions.
- Import staging area لا يكتب مباشرة في الجداول النهائية.
- CSV/XLSX importer مع mapping، profiling، duplicate detection وdry-run.
- Schema migrations عبر Alembic.
- Row Level Security أو حراس tenant مثبتة باختبارات سلبية.
- Data lineage: مصدر كل قيمة، وقت الاستيراد، ومن اعتمدها.
- CDC/ETL فقط عبر adapters؛ لا اتصال مباشر دائم بقاعدة العميل دون عقد وضوابط.
- نسخ احتياطي مشفر واختبار استرجاع دوري.

### ما يجب توفيره

- تصدير من النظام القديم وعينات بيانات منزوعة الحساسية.
- قاموس الحقول وقواعد التطابق.
- نافذة ترحيل ومالك اعتماد النتائج.
- RPO/RTO ومدة الاحتفاظ.
- موافقة صريحة قبل استيراد البيانات الحقيقية.

## 14. المهام والأعمال والموافقات — P0/P1

### ما يركب

- Task/Case service: مالك، مسؤول، موعد، SLA، أولوية، تبعيات وأدلة.
- Temporal workflows للعمليات المضمونة، وجدولة قصيرة عبر النظام عند الحاجة.
- Rule engine بسيط ومقيد؛ يمنع تنفيذ كود مستخدم عشوائي.
- Approval policies حسب المبلغ، المجال، البيانات والقناة.
- Idempotency، retries محسوبة، dead-letter queue وmanual recovery.
- Audit chain تربط الطلب بالخطة والموافقة والتنفيذ والنتيجة.
- Calendar adapters لاحقًا لـMicrosoft/Google.

### ما يجب توفيره

- هيكل الصلاحيات والحدود المالية.
- مصفوفة من يطلب/يراجع/يوافق/ينفذ.
- أوقات العمل والعطل وSLA والتصعيد.
- الحسابات الخارجية للتقويم أو إدارة العمل عند تفعيلها.

## 15. الأمن وسلسلة توريد البرمجيات — P0

### ما يركب

- OIDC/OAuth2 PKCE، جلسات آمنة، MFA، refresh reuse detection.
- Microsoft Entra adapter للحسابات الشخصية والمؤسسية.
- SBOM عبر Syft، فحص ثغرات عبر Trivy، فحص أسرار عبر Gitleaks.
- توقيع صور الحاويات عبر Cosign، وتثبيت dependencies مع lockfiles.
- SAST/DAST واختبارات tenant escape وSSRF وfile bombs.
- CSP، CSRF، CORS allowlist، rate limits، webhook verification.
- تشفير النقل والتخزين، key rotation، immutable audit export.
- `hrb doctor` وفحوص backup/restore وdependency health.

### ما يجب توفيره

- Microsoft Application Client ID وTenant ID وClient Secret Value وRedirect URIs؛ القيم تحفظ في OpenBao فقط.
- نطاقات الدخول المسموحة وسياسة الحساب الشخصي مقابل المؤسسي.
- مسؤول أمان واستقبال التنبيهات.
- مدد الجلسات وسياسة MFA والاسترجاع.
- موعد صيانة شهري لتحديث الصور والمكتبات بعد الاختبارات.

## 16. قائمة ما يجب أن يوفره المالك — مختصرة وحقيقية

### مطلوب الآن لبناء النسخة الداخلية

1. صلاحية GitHub للفرع — متوفرة حاليًا.
2. خادم اختبار بموارد معروفة: CPU، RAM، disk، OS.
3. قرار التخزين: MinIO داخلي أو S3-compatible.
4. حساب OpenAI API بفوترة مستقلة ومفتاح داخل OpenBao.
5. Microsoft Entra: Client ID، Tenant ID، Secret Value، Redirect URIs.
6. مشروع Google Cloud Billing ومفاتيح Maps المقيدة.
7. نطاق بريد وبيانات مزود الإرسال مع SPF/DKIM/DMARC.
8. Meta Business/WABA ورقم WhatsApp عند مرحلة التواصل.
9. حساب SMS/Sender ID عند تفعيل الرسائل.
10. بادئة GS1 إن كانت رموز بيع بالتجزئة رسمية.
11. خطوط وشعارات وأصول مرخصة.
12. عينات مستندات وبيانات اختبار منزوعة الحساسية.
13. سياسات: البيانات المسموح إرسالها للذكاء، الاحتفاظ، التتبع، الموافقات، حدود الإنفاق.

### مطلوب لاحقًا فقط عند تفعيل الخدمة

- GPU للفيديو أو OCR المحلي الثقيل.
- شهادات توقيع/مزود توقيع إلكتروني.
- حسابات Apple/Google لتطبيقات الجوال.
- حسابات أعمال وقنوات ميديا.
- مزود GPS وأجهزة فعلية.
- ربط حكومي أو سعودي رسمي بعقد وتصريح.

## 17. ترتيب التنفيذ

1. P0: Capability Registry + job contract + object storage + OpenBao + observability + file scanning.
2. P0: عزل المؤسسات، audit، usage/cost ledger، approvals، idempotency.
3. P1: المستندات/OCR/PDF وBarcode/QR.
4. P1: الذكاء والترجمة ضمن سياسات البيانات.
5. P1: الخرائط والعناوين ثم GPS adapter.
6. P1: التواصل الفردي ثم القوالب والحملات.
7. P1/P2: الصور والفيديو وصفحات الهبوط والميديا.
8. P2: Marketplace للمهارات والموصلات بعد تثبيت العقود والاختبارات.

## 18. بوابة القبول لكل خدمة

لا توصف الخدمة بأنها جاهزة حتى تنجح جميع النقاط:

- مثبتة بإصدار مقيد وlockfile/SBOM.
- أسرارها في OpenBao ولا تظهر في Git أو logs.
- tenant isolation واختبار وصول سلبي.
- timeout، retry، idempotency وdead-letter/recovery.
- قياس تكلفة وحدود استخدام.
- موافقة بشرية للإجراءات الحساسة.
- سجل تدقيق كامل.
- health check وmetrics وalerts.
- اختبارات عربية وRTL عند وجود مخرجات مرئية.
- fallback واضح عند تعطل المزود.
- export/delete وفق سياسة البيانات.
- runbook ونسخ احتياطي واسترجاع مجرب.

## 19. مراجع تقنية رسمية

- OpenAI API: https://platform.openai.com/docs/api-reference/responses
- Temporal workflows: https://docs.temporal.io/workflow-execution
- Google Address Validation: https://developers.google.com/maps/documentation/address-validation
- Google Routes API: https://developers.google.com/maps/documentation/routes
- Gotenberg/LibreOffice: https://gotenberg.dev/docs/convert-with-libreoffice/convert-to-pdf
- GS1 standards: https://ref.gs1.org/docs/
- PostGIS: https://postgis.net/documentation/
- OpenTelemetry: https://opentelemetry.io/docs/
- NATS JetStream: https://docs.nats.io/nats-concepts/jetstream
- OpenBao: https://openbao.org/docs/
