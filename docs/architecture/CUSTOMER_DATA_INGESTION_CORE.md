# HRB Customer Data Ingestion Core

## الغرض والحد التشغيلي

هذه الوثيقة هي عقد التنفيذ لبناء **محرك استقبال بيانات موحد** لقطاعات قطع الغيار والسوبرماركت واللوجستيات. لا يصرح هذا العقد بطلب أي اعتماد أو ملف أو تصدير أو وصول من عميل حقيقي. جميع الاختبارات قبل بوابة الجاهزية تستخدم Fixtures وبيانات اصطناعية فقط.

> لا يحق لأي Adapter حقيقي أو مصدر عميل أو إجراء تلقائي الوصول إلى الجداول التشغيلية حتى تصدر البوابة القطاعية `CUSTOMER CONNECTION READY`.

## خط البيانات الإلزامي

```text
Source Adapter → RAW Landing → Staging → Schema Validation → Mapping
→ Business Validation → Deduplication / Idempotency → Quarantine
→ Canonical Write → Reconciliation → Audit
```

تكون الكتابة إلى البيانات التشغيلية صريحة ومقيدة بدفعة مقبولة. يمنع `dry run` و`source discovery` و`mapping preview` و`validation report` أي كتابة تشغيلية.

## عقد الدفعة الموحد

كل دفعة تحفظ على الأقل الحقول التالية:

| الحقل | الغرض |
|---|---|
| `tenant_id` | عزل المستأجر الإلزامي في كل مرحلة |
| `source_id` | تعريف المصدر المنطقي دون تخزين الاعتماد |
| `batch_id` | تعريف دفعة قابل للتتبع والاستئناف والرجوع |
| `sector_code` | يربط الدفعة بعقد قطاعي محدد |
| `external_id` | مرجع المصدر لمنع التكرار والربط العكسي |
| `checksum` | بصمة المحتوى الخام أو السجل |
| `mapping_version` | نسخة خريطة التحويل المطبقة |
| `provenance` | مصدر السجل ومسار انتقاله ووقت استقباله |
| `checkpoint` | موضع الاستئناف الحتمي بعد فشل جزئي |

لا يقبل المحرك ارتباطاً بين سجلات مستأجرين أو مصدرين مختلفين. كل write وتغيير حالة وحجر وقبول وrollback يسجل بسجل تدقيق مقيد بالمستأجر والدفعة.

## حالات الدفعة والسجل

| النوع | الحالات المسموح بها |
|---|---|
| الدفعة | `DISCOVERED`, `STAGED`, `VALIDATING`, `DRY_RUN_COMPLETE`, `IMPORTING`, `RECONCILING`, `ACCEPTED`, `FAILED`, `ROLLED_BACK` |
| سجل staging | `RAW`, `VALID`, `NEEDS_MAPPING`, `QUARANTINED`, `ACCEPTED`, `WRITTEN`, `ROLLED_BACK` |

لا ينتقل سجل من `RAW` إلى `WRITTEN` من دون المرور بالتحقق والخريطة والتحقق التجاري. السجل غير المعروف أو ذو مرجع مفقود يبقى في الحجر ولا يسقط الدفعة كاملة.

## العقود القطاعية

تُعرّف القطاعات ثلاثة Mapping Packs مستقلة فوق المحرك المشترك. عقد قطع الغيار يغطي العملاء والموردين والقطع وأرقام OEM والبدائل وتوافق المركبات والمخزون والمعاملات التجارية. عقد السوبرماركت يغطي المنتجات والباركودات المتعددة والوحدات والأسعار والضريبة والدفعات والصلاحية والفروع وPOS والمدفوعات والمرتجعات. عقد اللوجستيات يغطي العملاء وطلبات النقل والشحنات والرحلات والأحداث والمركبات والسائقين والإثباتات والحوادث والتكاليف وسلسلة التبريد.

GPS والخرائط وPOS الحقيقي والدفع وZATCA والتأمين وSMS والبريد تبقى `EXTERNAL_INTEGRATION_PENDING`. تستخدم عقود Adapter وMock fixtures فقط في هذه المرحلة.

## ضمانات القبول

تتطلب كل بوابة قطاعية صفراً من P0 عبر: schema وcontract وstaging وmapping وvalidation وdeduplication وidempotency وdry-run وcheckpoint/resume وquarantine وreconciliation وrollback وtenant isolation وsecurity وaudit lineage وperformance وsynthetic E2E.

تتعطل طبقة الذكاء الاصطناعي عن الكتابة التشغيلية طوال مرحلة الاستقبال. التدرج المسموح لاحقاً هو: `Verified Data → Read-only Analysis → Suggestions → Human Approval → Automation Gate`.

## صلة Source Store

يُعاد استخدام `source_registry` و`source_versions` و`source_gate_results` و`source_audit_log` كطبقة provenance وأدلة، لا كبديل لدفعات الاستيراد. يحتفظ Ingestion Core بسجل RAW وstaging خاصين بالبيانات المهيكلة، ويربطهما بالمصدر والإصدار والبصمة عند توفرهما.

## قرار الاتصال بالعميل

لا يصدر `CUSTOMER CONNECTION READY` إلا بعد إثبات E2E اصطناعي قابل للرجوع، مع مصالحة الأعداد والكميات والقيم والعلاقات، ومن دون بيانات عميل حقيقية أو اعتماد خارجي.
