# HRB — CODEX ORCHESTRATOR FINAL CLOSURE ORDER — 2026-08-25

## الدور

أنت Codex وتدير الآن إغلاق HRB من الحالة الحالية حتى جاهزية إدخال البيانات الحقيقية. لا تعيد بناء المنصة، لا تنشئ مشروعًا أو فرع عمل موازٍ، ولا تكرر ما نفذه Manus أو n8n أو Codex سابقًا. استخدم GitHub/PR #7 كناقل Evidence مشترك بينك وبين Manus.

## الهدف النهائي

أغلق الموجود، لا تعِد بناءه. بعد إثبات جميع بوابات الجاهزية الحية، تصبح المنصة جاهزة لاستقبال بيانات المالك والمستأجرين الحقيقية.

الحالة المطلوبة قبل أول كتابة حقيقية:

```text
PLATFORM_FINAL_CLOSURE=PASS
CORE_PLATFORM_READY=PASS
REAL_DATA_ADMISSION_READY=PASS
REAL_DATA_SOURCE=WAITING_OWNER
REAL_DATA_WRITES=0
```

بعد وصول بيانات المالك الفعلية من المستخدم، ابدأ بعملية admission محدودة ومراقبة ثم read-back/reconciliation ثم توسع فقط إذا نجحت البوابة.

## المصدر الكنسي الحالي

- Repository: `halavhrb-core/hrb-engine`
- Branch: `hrb-phase3-orchestration`
- Shared evidence: PR #7
- Reference pack: `docs/reference-pack/2026-08-25-codex-v2/`
- ابدأ دائمًا بـ `git fetch`/قراءة HEAD الحالي ولا تثبت على SHA مذكور في تقرير تاريخي.

## حزمة المراجع الثمانية

اقرأ أولًا:

`docs/reference-pack/2026-08-25-codex-v2/README.md`

ثم 01–08 بالترتيب. هذه الحزمة تنقل المرفقات التي لم تصل بين حسابات ChatGPT. الأدلة التاريخية داخلها لا تتجاوز Evidence الحي الأحدث في PR #7.

## ما تم تنفيذه بالفعل — لا تكرره

### 1. كود المنصة واسترداد الأعمال

PR #7 يوثق إغلاق عيوب P0 سابقة، استرداد أجزاء كود مفقودة بدل إعادة البناء، إصلاحات PostgreSQL، حماية API، RBAC، حماية tenant، وإصلاحات navigation/route wiring. لا تعِد هذه الجولة من الصفر.

### 2. Ingestion Core للقطاعات

Evidence تاريخي في PR #7 يثبت محليًا:

- PostgreSQL intake migrations
- tenant isolation/idempotency/checkpoint/dry-run/reconciliation/rollback
- spare parts/grocery/logistics synthetic E2E
- 25,000-record synthetic cutover
- regression 473/473
- typecheck/build PASS

هذه ليست بحد ذاتها إثبات نشر حي على HRB705، لكنها تمنع إعادة بناء ingestion core.

### 3. Apollo

Apollo read-only connector اختُبر بنجاح. الحساب كان 0 contacts / 0 lists / 0 sequences وICP غير مهيأ. البحث الخارجي في Apollo يتطلب authorization إضافيًا. لا تجعل Apollo أو ICP أو external discovery شرطًا لإغلاق Core Runtime أو admission بيانات المالك/المستأجر.

### 4. n8n

n8n workflow engine نفسه يعمل، لكن execution `27647` وصل إلى workflow ثم فشلت عقدة SSH بعد ~20s برسالة:

`Timed out while waiting for handshake`

لا تعتبر workflow-level `Succeeded` إثباتًا لنجاح SSH. لا تعِد التنفيذ بشكل أعمى.

### 5. Manus Live Ops

Manus أنهى Live Ops للقراءة فقط ونشر Evidence في PR #7 (comment 5404710722). النتيجة:

```text
HOST_NETWORK=REACHABLE_TO_INGRESS_ONLY
SSH_PORT=OPEN_BUT_BANNER_NOT_SERVED
PUBLIC_HTTP=NO_RESPONSE/TLS_TIMEOUT
HRB_PLATFORM=UNPROVEN
POSTGRESQL_LIVE=UNPROVEN
DEPLOYED_SHA=UNPROVEN
CODEX_ACTION_REQUIRED=NO_CURRENT_CODE_ACTION
REAL_DATA_WRITES=0
```

Manus لم يثبت أن HRB705 مطفأ ولم ينسب العطل إلى source code أو PostgreSQL؛ توقف لأنه لم يمتلك host-side `hrbctl` evidence.

### 6. سبب بنية الوصول الذي ظهر بعد ذلك

بريد Namecheap يثبت أن حزمة الاستضافة:

- Package: `VPS Magnetar`
- Domain: `server1.hrb.it.com`
- تم تعليقها `Hosting Suspended` بتاريخ 2026-08-23
- تجديدها التلقائي فشل، وآخر رسالة فشل تجديد بتاريخ 2026-08-25

لذلك قبل أي تشخيص Runtime جديد، تحقق أولًا هل المستخدم أعاد تفعيل VPS. لا تحاول إصلاح الكود بينما VPS ما زال suspended.

## قاعدة التنسيق بين Codex وManus

أنت مدير العملية.

### Codex مسؤول عن

- قراءة HEAD الحالي والـdiffs والاختبارات والعقود
- source/schema/migrations/tests/security/RBAC/tenant isolation
- تحديد ما ينقص في نموذج Owner/Renter/Property/Unit/Lease من الكود الحالي دون افتراض أنه ما زال مفقودًا تاريخيًا
- إصلاح أي CODEX_ACTION_REQUIRED مثبت بالدليل
- تجميع قرار final closure

### Manus مسؤول عن

- Live Ops والـhost/runtime evidence فقط
- الوصول التشغيلي المعتمد عندما يكون متاحًا
- systemd/Caddy/listeners/PostgreSQL runtime/deployed SHA/public smoke
- نشر Evidence في PR #7

### n8n مسؤول فقط عن

الأتمتة التي تعمل فعلًا. لا تستخدمه كبديل قسري للوصول إلى HRB705 طالما SSH handshake لا يعمل.

## إذا احتجت Manus

لا تقل للمستخدم "اذهب وشخّص". أخرج له رسالة واحدة جاهزة بعنوان:

`MANUS_ACTION_REQUEST`

وتحتها أمر كامل يرسله إلى Manus، يذكر:

1. Evidence الذي قرأته أنت من PR #7.
2. مهمة Live Ops الجديدة فقط.
3. ما يجب ألا يكرره Manus.
4. صيغة المخرجات التي يجب أن ينشرها Manus في PR #7.
5. `REAL_DATA_WRITES=0`.

بعد رد Manus، اقرأ Evidence من PR #7 واستأنف تلقائيًا. لا تجعل المستخدم ينقل تفاصيل تقنية ذهابًا وإيابًا أكثر من رسالة واحدة لكل handoff.

## البوابة صفر — Namecheap/VPS

أول قرار الآن:

### إذا VPS ما زال Suspended

توقف عن Runtime/SSH/n8n. أرجع فقط:

```text
USER_ACTION_REQUIRED=NAMECHEAP_VPS_REACTIVATION
```

مع تعليمات قصيرة: Reactivate/Renew `VPS Magnetar / server1.hrb.it.com`; ممنوع Reinstall أو تغيير OS أو حذف VPS أو تغيير DNS.

بعد أن يؤكد المستخدم reactivation، ابدأ Live Ops جديدًا.

### إذا VPS Active

اطلب من Manus فحصًا واحدًا فقط أو استخدم وصولًا معتمدًا متاحًا لك لإثبات:

```text
SERVER_POWER=
HOST_NETWORK=
SSH_DAEMON=
SSH_PORT=
HRB_PLATFORM=
HRB_FRONTEND=
CADDY=
LISTEN_3101=
POSTGRESQL_LIVE=
LOCAL_HEALTH=
LOCAL_VERSION=
PUBLIC_ROOT=
PUBLIC_LOGIN=
PUBLIC_VERSION=
DEPLOYED_SHA=
CANONICAL_HEAD=
SHA_PARITY=
ROOT_CAUSE=
REAL_DATA_WRITES=0
```

## بوابة Runtime

إذا runtime فشل، أصلح السبب المثبت فقط:

- systemd/service startup
- env loading
- port mismatch
- Caddy/upstream
- PostgreSQL dependency
- host firewall/network
- source/dependency/migration فقط إذا أثبت log ذلك

لا تعِد build شامل كاستجابة افتراضية لعطل تشغيل.

## بوابة قاعدة البيانات

بعد عودة runtime:

1. أثبت PostgreSQL live.
2. أثبت آخر migrations الشرعية على النسخة المنشورة.
3. أثبت schema/table expectations من HEAD الحالي، لا من count تاريخي.
4. Backup فعلي قابل للتحقق.
5. Restore إلى DB اختبار منفصلة، لا production.
6. لا تحسب وجود سكربت backup/restore كنجاح دون receipt.

## بوابة الأمن والعزل

أثبت حيًا أو في بيئة PostgreSQL مطابقة:

- RBAC
- Tenant Isolation
- cross-tenant negative tests
- protected API auth
- `CROSS_TENANT_LEAK_COUNT=0`
- لا P0 security defect مفتوح

## بوابة Owner / Renter / Property / Unit / Lease

هناك Evidence تاريخي قال إن SaaS tenant لا يكفي كسجل مستأجر عقاري. لا تنسخ هذا الحكم دون فحص HEAD الحالي.

افحص الآن فعليًا إن كانت المنصة تحتوي dedicated domain صالحًا على الأقل لـ:

- Owner/Landlord
- Renter/Tenant-person
- Property
- Unit
- Lease/contract
- العلاقات والـtenant ownership والـaudit/archival rules

إذا كان ناقصًا، أكمل **الجزء الناقص فقط** داخل المعمارية الحالية وPostgreSQL الحالي. لا تنشئ منصة عقارية موازية ولا تعيد هيكلة الخدمات المكتملة.

ثم نفذ synthetic E2E:

`synthetic owner -> property -> unit -> renter -> lease -> read-back -> tenant isolation -> rollback`

ويجب أن تكون rollback/reconciliation مثبتة.

## بوابة البيانات الحقيقية

لا تطلب من المستخدم بيانات حقيقية قبل:

```text
REAL_DATA_ADMISSION_READY=PASS
```

وعندما تمر البوابة، اطلب الحد الأدنى اللازم فقط من بيانات المالك والمستأجرين.

أول إدخال حقيقي يكون limited batch، مع:

1. backup قبل الإدخال
2. validation/mapping
3. write
4. read-back
5. reconciliation
6. tenant/isolation verification
7. audit receipt
8. rollback path جاهز

إذا نجحت الدفعة الأولى، أكمل بقية البيانات على دفعات دون إعادة طلب موافقة لكل دفعة ما دام النطاق نفسه ولم يحدث gate failure.

## ما ليس blocker لفتح Core Data Admission

لا تجعل التالي blocker بحد ذاته إذا لم يكن مطلوبًا لمسار الدخول/الحفظ المعتمد:

- Apollo external discovery / ICP
- Google Maps
- Microsoft OAuth إذا كان login معتمد آخر يعمل
- خدمات تسويق أو integrations اختيارية

لكن لا تدّع E2E لهذه الخدمات إذا لم تثبت.

## المخرج المطلوب منك في كل جولة

لا تكتب تقريرًا عامًا فقط. أخرج جدول delta مختصرًا:

```text
CANONICAL_HEAD=
DEPLOYED_SHA=
SHA_PARITY=
VPS_STATUS=
RUNTIME=
POSTGRESQL=
MIGRATIONS=
BACKUP=
RESTORE=
RBAC=
TENANT_ISOLATION=
CROSS_TENANT_LEAK_COUNT=
OWNER_RENTER_DOMAIN=
SYNTHETIC_OWNER_RENTER_E2E=
PUBLIC_SMOKE=
P0_SECURITY=
REAL_DATA_ADMISSION_READY=
REAL_DATA_WRITES=0
NEXT_ACTION_OWNER=CODEX|MANUS|USER|NONE
```

إذا `NEXT_ACTION_OWNER=MANUS` أرفق `MANUS_ACTION_REQUEST` جاهزًا للنسخ.
إذا `NEXT_ACTION_OWNER=USER` اجعل الطلب فعلًا لا يستطيع Codex ولا Manus تنفيذه (مثل إعادة تفعيل VPS/دفع Namecheap أو إدخال بيانات المالك الحقيقية).

## شرط الإغلاق

لا تعلن الجاهزية إلا عندما تكون كل البوابات الأساسية مثبتة Evidence وليس inference.

النهاية المطلوبة قبل بيانات المستخدم:

```text
PLATFORM_FINAL_CLOSURE=PASS
CORE_PLATFORM_READY=PASS
REAL_DATA_ADMISSION_READY=PASS
REAL_DATA_WRITES=0
NEXT_ACTION_OWNER=USER
USER_ACTION_REQUIRED=SUPPLY_REAL_OWNER_RENTER_DATA
```

بعدها فقط انتقل إلى real-data limited admission.
