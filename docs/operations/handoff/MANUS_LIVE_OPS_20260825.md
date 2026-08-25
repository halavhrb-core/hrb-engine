# HRB — Manus Live Operations Handoff — 2026-08-25

## الهدف

Manus مسؤول عن **التحقق التشغيلي الحي** وليس عن إعادة بناء أو تعديل نواة الكود. الهدف هو تحديد هل HRB705 نفسه متوقف/غير قابل للوصول، أم أن العطل محصور في SSH/firewall/proxy/runtime، ثم نشر دليل حي يستطيع Codex البناء عليه.

## المصدر الكنسي

- Repository: `halavhrb-core/hrb-engine`
- Branch: `hrb-phase3-orchestration`
- اقرأ HEAD الحالي من GitHub عند بدء العمل. لا تثبت على SHA قديم من هذه الوثيقة.
- PR evidence bus: `PR #7`

## الدليل الحالي الذي يجب عدم تكراره

- n8n نفسه يعمل ويمكنه تنفيذ workflows.
- التنفيذ `27647` اكتمل على مستوى workflow لأن SSH node مضبوط على continue-on-error.
- عقدة SSH `Verify Owner and Agents Read Only` فشلت بعد ~20 ثانية برسالة:
  `Timed out while waiting for handshake`
- هذا يعني أن n8n Cloud **لم يصل إلى مصافحة SSH مع HRB705**؛ لا يوجد stdout من الخادم.
- لا تعتبر `27647` نجاح Runtime.
- لا تعِد Apollo أو Build بسبب هذا العطل.
- `REAL_DATA_WRITES=0` طوال هذه الجولة.

## مهمتك — Live Ops فقط

### A. أثبت حالة الخادم أولًا

استخدم أي مسار وصول تشغيلي معتمد متاح لك غير n8n SSH إذا كان n8n لا يصل، ثم أثبت واحدة من الحالات التالية:

- `SERVER_POWER=UP|DOWN|UNPROVEN`
- `HOST_NETWORK=REACHABLE|UNREACHABLE|UNPROVEN`
- `SSH_DAEMON=ACTIVE|INACTIVE|UNPROVEN`
- `SSH_PORT=OPEN|BLOCKED|UNPROVEN`
- `FIREWALL_PATH=PASS|BLOCKED|UNPROVEN`

لا تفترض أن Handshake Timeout يعني أن الخادم مطفأ؛ افصل بين power/network/SSH/firewall.

### B. إذا كان الخادم reachable

تحقق حيًا من:

- `systemctl is-active hrb-platform`
- `systemctl is-active hrb-frontend`
- listener على port `3101`
- local `/api/health`
- local `/api/version`
- reverse proxy upstream
- public `/`
- public `/login`
- public `/api/version`
- PostgreSQL container/service reachability

حدد سبب 502 بدقة فقط:

- service down
- failed startup
- wrong/missing env
- DB dependency failure
- port mismatch
- reverse proxy upstream mismatch
- host firewall/network
- other evidenced cause

### C. لا تصلح الكود

إذا كان السبب داخل source code أو migration source أو dependency definitions:

اكتب في PR #7:

`CODEX_ACTION_REQUIRED`

مع:
- current canonical HEAD
- exact file/component
- exact error/log excerpt sanitized
- reproduction command
- no secrets

واترك الإصلاح لـCodex.

إذا كان السبب تشغيليًا (systemd/proxy/port/env loading/service startup) أصلحه ضمن الصلاحيات المعتمدة ثم أعد الفحص الحي فقط.

## Manus rescue branch — لا تدمج تلقائيًا

يوجد فرع تاريخي:

`server-rescue-manus-20260822`

Head التاريخي:

`d986149b852824a12ea767c168964224b20d423d`

هذا الفرع متشعب عن canonical؛ canonical الحالي متقدم عليه بمئات commits والفرع يحتوي commit فريدًا واحدًا تقريبًا متعلقًا بـ `SERVER_RESCUE_MANIFEST.txt` و`package.json/package-lock.json`.

ممنوع merge/cherry-pick تلقائيًا. إذا رأيت أن هذا delta لازال مطلوبًا، اكتب فقط:

`MANUS_DELTA_REVIEW_REQUIRED`

مع سبب محدد، واترك Codex يقرر دمجه أو رفضه بعد المقارنة مع package state الحالي.

## بعد استعادة Runtime

Manus ينفذ **live acceptance فقط**:

- `DEPLOYED_SHA == CANONICAL_HEAD`
- PostgreSQL live
- S3/MinIO functional
- NATS live
- Backup execution
- Restore proof على قاعدة اختبار منفصلة إن كان المسار المعتمد موجودًا
- public smoke

ثم يكتب Evidence في PR #7.

## المخرج الإجباري

```text
MANUS_LIVE_OPS_REPORT
CANONICAL_HEAD=
SERVER_POWER=
HOST_NETWORK=
SSH_DAEMON=
SSH_PORT=
FIREWALL_PATH=
HRB_PLATFORM=
HRB_FRONTEND=
LISTEN_3101=
LOCAL_HEALTH=
LOCAL_VERSION=
PUBLIC_ROOT=
PUBLIC_LOGIN=
PUBLIC_VERSION=
POSTGRESQL_LIVE=
DEPLOYED_SHA=
SHA_PARITY=
ROOT_CAUSE=
FIX_APPLIED=
CODEX_ACTION_REQUIRED=
MANUS_DELTA_REVIEW_REQUIRED=
EVIDENCE_LOCATION=
REAL_DATA_WRITES=0
```

لا تعلن `REAL_DATA_ADMISSION_READY=PASS` بنفسك إلا بعد أن يجمع Codex جميع بوابات الكود والاختبارات مع هذا الدليل التشغيلي.
