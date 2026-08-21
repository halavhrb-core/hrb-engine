# خطة n8n الخاصة بمنصة HRB

## المبدأ

تُستخدم n8n كمنسق تنفيذ لا كمصدر بيانات أو صلاحيات. **HRB API وPostgreSQL هما مصدر الحقيقة**؛ تحفظ n8n فقط معرّفات العمليات وإيصالات موجزة. لا تحمل عقد workflows أسرارًا نصية في ملفات Git، ولا تنقل بيانات عميل كاملة إلى سجل التنفيذ.

## طبقات التدفقات

| التدفق | المحفز | صلاحية التنفيذ | الكتابة | الناتج | الحالة |
|---|---|---|---|---|---|
| HRB705 Readiness | زر المالك أو جدول منخفض التكرار | Platform Owner | لا كتابة | إيصال DB/عزل/خدمة | التصميم جاهز؛ ينتظر قناة خادمية |
| Canonical Deploy | Webhook محمي مع SHA متوقع | Release Operator | نشر فقط بعد الحراس | SHA حي + صحة + rollback receipt | موجود، متوقف بحد التنفيذ |
| Smart Edge Intake | webhook موقّع من Edge | Service identity مقيدة بمستأجر | RAW/Staging فقط | batch receipt/quarantine | مصدر HRB جاهز؛ لا بيانات حقيقية |
| Integration Verification | عودة OAuth أو فحص مزود | Admin/Owner | حالة التكامل فقط | verified/blocked receipt | لا ACTIVE يدويًا |
| Backup Verification | جدول يومي منخفض التكرار | Release Operator | ملف نسخة خارج Git | backup SHA + restore receipt | قابل للتشغيل على خادم معتمد |
| Decision Pulse | حدث إداري مع اعتماد مالك | Owner only | ledger append فقط | اقتراحان + أثر قبول | موجود في النواة |

## سياسة الحالات

```text
NOT_CONFIGURED → CONFIGURED → VERIFYING → CONNECTED_VERIFIED
                                      └→ BLOCKED
CONNECTED_VERIFIED → STALE (عند انتهاء TTL أو فشل آخر فحص)
```

لا يجوز لأي Workflow أو مستخدم تعيين `CONNECTED_VERIFIED` أو `ACTIVE` يدويًا. يتطلب الانتقال فحصًا خادميًا، هوية مزود معتمدة، وإيصال تدقيق. GPS والتأمين يبقيان محجوبين عن بيانات تشغيلية حقيقية إلى أن يكتمل ذلك.

## تصميم فحص HRB705 المقيد بالقراءة

يتصل التدفق بالخادم عبر اعتماد SSH مخزن في n8n فقط، ويشغّل:

```bash
sudo /usr/local/sbin/hrb705-readonly-readiness
```

لا يُسمح بعقد Shell أخرى في تدفق الجاهزية. يجب أن تعيد النتيجة الحقول التالية فقط:

```text
HRB705_SSH
POSTGRES_RUNNING
DB_CONNECTION
DB_TABLES
INGESTION_TABLES_PRESENT
INTAKE_BATCHES_COUNT
STAGING_ROWS_COUNT
RECONCILIATION_COUNT
TENANT_ISOLATION_CHECK
API_SMOKE
LIVE_SYNC
ERROR_SUMMARY
```

## ضوابط البيانات والأسرار

يستخدم كل تدفق أقل صلاحية لازمة، وتفصل بيانات الاعتماد حسب: نشر، فحص، موصل، ونسخ. لا يُعرض `DATABASE_URL` أو OAuth secret أو API key في mappers أو Slack أو email أو execution logs. أي حمولة فوق حد الحجم، أو متضمنة بيانات عميل غير مطلوبة، تحول إلى quarantine في HRB بدل إعادة نشرها داخل n8n.

## التشغيل والاسترداد

لا يبدأ النشر إذا كان `expected_sha` مختلفًا عن رأس GitHub، أو إذا فشلت الترحيلات، أو إذا لم تكن النسخة السابقة قابلة للrollback. عند توقف n8n، لا تتحول التدفقات إلى نجاح زائف؛ يبقى الناتج `BLOCKED_EXTERNAL` ويستعمل المسار الخادمي الكنسي `scripts/deploy-from-ssh.sh` عند توفر قناة SSH موثقة.

> قبل استيراد هذه الخطة إلى n8n جديد، يُنشأ project منفصل لـHRB، وتضاف credentials من مدير أسرار البيئة الجديدة فقط، ثم يُختبر Readiness أولًا على HRB705 أو الخادم البديل قبل تفعيل أي webhook أو schedule.
