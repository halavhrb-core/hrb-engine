# HRB Ingestion Core — Gate Evidence

**تاريخ التحقق:** 2026-08-19
**النطاق:** قطع الغيار، السوبرماركت، واللوجستيات فقط.
**مصدر البيانات:** Fixtures اصطناعية مولّدة محليًا؛ لم يُطلب ولم يُستقبل ملف أو اعتماد أو API أو سجل لعميل حقيقي.

> هذه الوثيقة لا تعلن جاهزية اتصال العميل. بل تثبت أن طبقة الاستقبال المشتركة اجتازت بواباتها المحلية، وأن أي اتصال حقيقي يظل محجوبًا إلى أن تصدر موافقة منفصلة على مستوى القطاع.

## ما بُني واستُرد

| الطبقة | الدليل في المصدر | الحالة |
|---|---|---|
| الدفعة وRAW staging والتدقيق | `drizzle/0026_ingestion_core_staging.sql` و`server/routers/ingestionCore.ts` | PASS |
| العزل | كل الاستعلامات تستمد `tenant_id` من الجلسة عبر `resolveTenantId`؛ لا يقبل API حقل tenant من المدخلات | PASS |
| mapping وdry-run والحجر | `configureMapping` و`dryRun`؛ لا تكتب مرحلة dry-run أي جدول تشغيلي | PASS |
| اعتماد إنساني ثم كتابة | `applyBatch` يتطلب `DRY_RUN_COMPLETE` ومرجع موافقة، ثم يستدعي عقد الكيان allowlisted فقط | PASS |
| idempotency وprovenance | `external_id` و`checksum` و`intake_canonical_writes` | PASS |
| المصالحة والرجوع | `intake_reconciliation_runs` و`rollbackBatch` المقيدان بـ`tenant_id + batch_id` | PASS |
| كيانات اللوجستيات الناقصة | `trip_events`, `cold_chain_profiles`, `delivery_evidence` في `0027_sector_intake_completeness.sql` | PASS محليًا |
| مدفوعات السوبرماركت | `payments` في `0027_sector_intake_completeness.sql` | PASS محليًا |

## نطاق العقود الحالية

| القطاع | العقود المقبولة محليًا | الجداول التشغيلية allowlisted |
|---|---|---|
| قطع الغيار | `SPARE_PART` | `spare_parts` |
| السوبرماركت | `GROCERY_ITEM`, `PAYMENT` | `grocery_items`, `payments` |
| اللوجستيات | `SHIPMENT`, `TRIP_EVENT`, `COLD_CHAIN_PROFILE`, `DELIVERY_EVIDENCE` | `shipments`, `trip_events`, `cold_chain_profiles`, `delivery_evidence` |

لا ينفذ المحرك أي جدول غير هذا allowlist، ولا يبني اسم جدول أو عمود من إدخال المستخدم. السجل الموجود مسبقًا ضمن المستأجر نفسه يعامل كـidempotent observation؛ لا يصبح ملكًا للدفعة ولا يمكن للرجوع حذفه.

## أدلة التحقق المنفذة

| البوابة | الأمر/الاختبار | النتيجة |
|---|---|---|
| ترحيلات الاستقبال | `provision-test-database.sh` على `hrb_ingestion_core_test_v3` | 101 جدولًا؛ 0026 و0027 PASS |
| فحص النوع | `pnpm check` | PASS |
| E2E النواة | `ingestion-core.db.test.ts` | 3/3 PASS |
| E2E العقود الأساسية | `ingestion-core.contracts.db.test.ts` | 1/1 PASS |
| اكتمال الكيانات الجديدة | `ingestion-core-completeness.db.test.ts` | 2/2 PASS |
| Fixtures | `sector-fixtures.test.ts` | 1/1 PASS؛ 10,000 قطع، 10,000 منتجات، 5,000 شحنة |
| Cutover واسع | `ingestion-core.volume.db.test.ts` | 25,000 سجل اصطناعي؛ staging → dry-run → approval → reconciliation → rollback PASS |
| الانحدار الكامل | `pnpm test` مع `DATABASE_URL` الاختباري | 473/473 PASS على 57 ملفًا |
| بناء الإنتاج | `pnpm build` | PASS؛ `dist/index.js` = 648.4kb |

## الحدود المقصودة المتبقية

| البند | السبب | الحالة |
|---|---|---|
| مصدر أو اعتماد عميل حقيقي | قاعدة `CUSTOMER CONNECTION READY` تمنع ذلك قبل موافقة قطاعية مستقلة | BLOCKED BY POLICY |
| GPS/Maps أو POS أو بوابة دفع أو ZATCA أو تأمين أو SMS أو بريد حقيقي | خارجي ومفصول عن مرحلة الاستقبال؛ لا يوقف Core | EXTERNAL_INTEGRATION_PENDING |
| طبقة الذكاء الاصطناعي للكتابة التشغيلية | السياسة الحالية هي Read-only → Suggestions → Human Approval → Automation Gate | OFF BY DESIGN |
| نشر `hrb.it.com` | هذا التحقق محلي فقط ولا يثبت SHA الحي بعد | NOT ATTEMPTED |
