# Exact Manus Task Pack — HRB Private Source-Bound Agents

```text
استأنف على المستودع الرسمي فقط ولا تبدأ مشروعاً أو فرعاً أو منصة بديلة.

Repository: halavhrb-core/hrb-engine
Branch: hrb-phase3-orchestration
URL: https://hrb.it.com
Server: HRB705
Database: PostgreSQL only
Policy: HRB_SOURCE_BOUND_V1

قبل أي تعديل اقرأ بالترتيب:
1. AGENTS.md
2. docs/operations/CURRENT_STATE.md
3. docs/operations/HRB_OPERATING_SOURCE.md
4. docs/operations/TASK_LEDGER.json
5. config/domains.yaml
6. config/source-bound-agents.json
7. config/source-governance.json
8. server/_core/sourceBoundAgents.ts
9. server/privacy-gates.test.ts
10. docs/operations/PRIVATE_SOURCE_AGENTS_PLAN.md

نفّذ فقط TASKS 7-10 التالية:

TASK 7 — Source Ingestion & Version Store
- PostgreSQL schema/migrations غير مدمرة للمصادر والإصدارات والاعتمادات والرفض والانتهاء والسحب.
- مصدر = owner/tenant + classification + purpose + tags + version + sha256 + status + created/verified/revoked timestamps.
- حالات المصدر: PENDING -> QUARANTINED/REJECTED أو VERIFIED -> EXPIRED/REVOKED/SUPERSEDED.
- ملفات المصدر في HRB-owned storage فقط، tenant-prefixed، لا Manus/Forge storage.
- Upload/import محمي مع type/size validation وmalware-policy hook وaudit.
- لا يصبح أي مصدر قابلاً للإجابة قبل G1..G5 كلها PASS.

TASK 8 — Owner Agent & Source Manager
- شاشة owner-only داخل HRB وليس موقعاً منفصلاً.
- إدارة الوكلاء الخاصة: تشغيل/تعطيل، المجال، source tags، المصادر المسموحة، التغطية، الإصدار، آخر تحديث، البوابات الخمس.
- إدارة المصادر: رفع، نسخة جديدة، اعتماد، رفض، تعليق، سحب، انتهاء، سجل تاريخ، provenance وSHA.
- إظهار لماذا رُفضت الإجابة وأي بوابة فشلت.
- لا تعرض secrets أو raw credentials.

TASK 9 — Refresh & Verification Pipeline
- refresh يدوي وجدولي للمصادر المتصلة فقط.
- كل تحديث ينشئ version جديداً ولا يكتب فوق القديم.
- freshness + duplicate + conflict + authority + purpose fit.
- المصادر المتعارضة تدخل REVIEW_REQUIRED ولا تتم تسويتها تلقائياً.
- Prompt Injection داخل المصدر يُعامل كمحتوى غير موثوق ولا يغير تعليمات النظام.
- quarantine قبل الاعتماد.
- audit + idempotency + retry limits + rollback reference.
- إذا connector غير متاح: BLOCKED_CONNECTOR بالاسم والصلاحية المطلوبة فقط.

TASK 10 — Source-Grounded Agent Runtime E2E
- اربط الوكلاء الخاصة داخل Owner Portal.
- عند كل سؤال: route agent -> retrieve VERIFIED source pack -> gates -> answer/refuse.
- ممنوع public web، model memory، unapproved connector، cross-agent memory، أو مصدر PENDING/REVOKED/EXPIRED.
- إذا استُخدم OpenAI/DeepSeek لاحقاً، أرسل فقط source pack المسموح والنص المنقى، واطلب من النموذج عدم إضافة أي حقيقة غير موجودة.
- كل جواب يحمل source ids + versions + sha256 + citations/excerpts المستخدمة.
- إذا لا يوجد دليل مباشر: REFUSED_NO_VERIFIED_SOURCE.
- نفّذ restart persistence، cross-tenant denial، role/admin denial، prompt injection، stale source، conflict source، revoked source، no-source tests.

معنى "وكلاء مجانيين":
- لا تضف اشتراك Agent خارجي جديد.
- الطبقة الأولى deterministic retrieval/refusal ولا تحتاج مكالمة نموذج خارجي.
- لا تدّع أن OpenAI/DeepSeek/Claude inference مجاني. أي model synthesis يبقى اختيارياً ومغلقاً حتى توجد credentials/entitlement معتمدة.

قواعد التنفيذ:
- PostgreSQL فقط.
- لا main.
- لا Force Push.
- لا حذف نهائي.
- لا DNS.
- لا destructive migration.
- لا secret rotation.
- لا بيانات حقيقية.
- لا ZATCA ولا banking production.
- لا تعتبر UI-only أو label إنجازاً.

الاختبارات الإلزامية:
- TypeScript 0 errors.
- production build.
- source-bound tests.
- privacy/admission/auth tests.
- PostgreSQL migration idempotency.
- owner-only access.
- cross-tenant denial.
- version/revoke/expire/conflict/quarantine tests.
- prompt-injection source tests.
- no-source refusal tests.
- deployed SHA parity + public/local health.

بعد التنفيذ:
- Commit واضح وPush non-force إلى hrb-phase3-orchestration.
- تحديث Draft PR #7.
- تحديث TASK_LEDGER.json وCURRENT_STATE.md.
- لا تقل COMPLETED إلا مع أدلة الاختبار والنشر.
- أعد فقط: ما تم فعلياً، tests، SHA، deployed SHA، المتبقي، BLOCKED_CONNECTOR الحقيقي.
```
