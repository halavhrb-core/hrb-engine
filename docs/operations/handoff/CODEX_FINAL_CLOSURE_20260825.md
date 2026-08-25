# HRB — Codex Final Closure Handoff — 2026-08-25

## الهدف

Codex مسؤول عن **الكود والبوابات النهائية**، ويستخدم أدلة Manus/Live Ops من PR #7 دون تكرارها. المطلوب الوصول إلى جاهزية كاملة لاستقبال البيانات الحقيقية مع إبقاء `REAL_DATA_WRITES=0` حتى يسلّم المالك البيانات.

## المصدر الكنسي

- Repository: `halavhrb-core/hrb-engine`
- Branch: `hrb-phase3-orchestration`
- اقرأ HEAD الحالي عند بدء العمل؛ لا تثبت على SHA مذكور في رسائل قديمة.
- Evidence bus: PR #7 + `docs/operations/evidence/` + `docs/operations/handoff/`

## ما لا يعاد

- لا إعادة Build من الصفر.
- لا إعادة Apollo.
- لا إعادة تفسير Owner/Tenant كـ Landlord/Renter عقاري.
- لا إعادة أعمال Manus التشغيلية إذا كانت مثبتة في PR #7.
- لا Termius كشرط على المالك.

## الدليل التشغيلي الحالي

- n8n workflow engine يعمل.
- execution `27647` ليس دليل Runtime ناجحًا.
- SSH node فشلت برسالة `Timed out while waiting for handshake`.
- هذا يثبت أن n8n Cloud لم يصل إلى SSH handshake مع HRB705.
- لا يثبت وحده هل الخادم مطفأ، أم network/firewall/SSH هو العائق.
- Manus Live Ops له ملف منفصل: `docs/operations/handoff/MANUS_LIVE_OPS_20260825.md`.

## واجهة العمل بين Codex وManus

### Manus يسلّم:

- `SERVER_POWER`
- `HOST_NETWORK`
- `SSH_DAEMON`
- `SSH_PORT`
- `FIREWALL_PATH`
- `HRB_PLATFORM`
- `HRB_FRONTEND`
- `LISTEN_3101`
- `LOCAL_HEALTH`
- `LOCAL_VERSION`
- `PUBLIC_ROOT`
- `PUBLIC_LOGIN`
- `PUBLIC_VERSION`
- `POSTGRESQL_LIVE`
- `DEPLOYED_SHA`
- `ROOT_CAUSE`
- `CODEX_ACTION_REQUIRED`

### Codex ينفذ:

إذا جاء `CODEX_ACTION_REQUIRED`, أصلح source/migration/dependency/config template فقط على canonical branch، ثم اختبر وادفع SHA جديدًا.

إذا كانت المشكلة تشغيلية فقط، لا تنشئ refactor؛ انتظر Manus/Live Ops لإغلاقها وإعادة الفحص.

## Manus rescue delta

يوجد فرع تاريخي:

`server-rescue-manus-20260822`

ويحتوي commit فريدًا:

`d986149b852824a12ea767c168964224b20d423d`

المقارنة الحالية تبين أن canonical متقدم عليه بمئات commits، والـdelta الفريد يدور حول:

- `SERVER_RESCUE_MANIFEST.txt`
- `package.json`
- `package-lock.json`

لا merge تلقائيًا. افحص فقط هل تغييرات package المطلوبة ما زالت غير ممثلة في canonical الحالي. إن كانت مغطاة بالفعل، سجّل:

`MANUS_DELTA=SUPERSEDED`

وإن كان جزء محدد ما زال مطلوبًا، cherry-pick/manual-port لأصغر delta بعد الاختبار، وليس دمج الفرع كله.

## بعد Runtime=PASS

أكمل بالترتيب:

1. `DEPLOYED_SHA == CANONICAL_HEAD`
2. PostgreSQL live + schema + migrations
3. PostgreSQL integration tests
4. RBAC E2E
5. Tenant Isolation E2E
6. `CROSS_TENANT_LEAK_COUNT=0`
7. S3/MinIO functional
8. NATS runtime
9. Backup actual
10. Restore proof on disposable DB
11. Synthetic data pipeline: validate/map/dedupe/write/read-back/reconcile/rollback
12. Browser/API smoke
13. Security regression

External optional integrations (Apollo external search, Maps if not needed for write, Microsoft OAuth if alternate approved auth is available) must not block Core Data Readiness unless technically required for the admission path.

## البيانات الحقيقية

لا توجد بيانات حقيقية مسلّمة الآن.

الهدف النهائي قبل طلبها:

```text
PLATFORM_FINAL_CLOSURE=PASS
CORE_PLATFORM_READY=PASS
REAL_DATA_ADMISSION_READY=PASS
REAL_DATA_SOURCE=WAITING_OWNER
REAL_DATA_WRITES=0
```

## المخرج الإجباري من Codex

```text
CODEX_FINAL_CLOSURE_REPORT
CANONICAL_HEAD=
DEPLOYED_SHA=
SHA_PARITY=
MANUS_LIVE_EVIDENCE=
MANUS_DELTA=
PUBLIC_RUNTIME=
POSTGRESQL=
MIGRATIONS=
POSTGRES_TESTS=
RBAC=
TENANT_ISOLATION=
CROSS_TENANT_LEAK_COUNT=
S3=
NATS=
BACKUP=
RESTORE=
SYNTHETIC_DATA_PIPELINE=
SECURITY_REGRESSION=
MICROSOFT_OAUTH=
GOOGLE_MAPS=
APOLLO_CORE_CONNECTOR_READY=PASS
APOLLO_EXTERNAL_DISCOVERY=PENDING_AUTHORIZATION
PLATFORM_FINAL_CLOSURE=
REAL_DATA_ADMISSION_READY=
REAL_DATA_SOURCE=WAITING_OWNER
REAL_DATA_WRITES=0
USER_ACTION_REQUIRED=
```

لا تعلن PASS لبوابة غير مثبتة بدليل حي/اختبار فعلي.
