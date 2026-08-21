# حزمة نقل HRB التشغيلية

## الغرض والنطاق

هذه الحزمة هي الإجراء الكنسي لنقل منصة **HRB — منصة إدارة الأعمال التكاملية** إلى خادم جديد، مع الإبقاء على البيئة السابقة حتى تحقق القبول النهائي. لا تحتوي هذه الوثيقة على كلمات مرور أو رموز أو روابط اتصال، ولا تجعل أي موصل خارجي نشطًا تلقائيًا بعد النقل.

> **بوابة البيانات الحقيقية:** تظل `REAL_DATA_ADMISSION=CLOSED` إلى أن تثبت بوابات Microsoft OAuth وGoogle Maps وعزل المستأجرين على البيئة المستهدفة بأدلة تشغيلية مستقلة.

## متطلبات البيئة

| الفئة | المتغيرات أو الخدمة | الغرض | الحالة عند النقل |
|---|---|---|---|
| أساسية | `DATABASE_URL`, `JWT_SECRET`, `HRB_ENCRYPTION_KEY`, `HRB_SECRET_ENCRYPTION_KEY` | قاعدة البيانات والجلسات والتشفير | إلزامية؛ تحفظ خارج Git |
| الهوية | `PUBLIC_APP_URL`, `COOKIE_DOMAIN`, `CORS_ORIGINS`, `OWNER_MICROSOFT_EMAILS` | النطاق والكوكي والمصادقة | إلزامية عند تغيير النطاق |
| Microsoft | `MICROSOFT_CLIENT_ID`, `MICROSOFT_TENANT_ID`, `MICROSOFT_CLIENT_SECRET` | OAuth المؤسسي | لا يُفعّل قبل فحص callback على النطاق الجديد |
| Maps | `VITE_GOOGLE_MAPS_BROWSER_KEY`, `GOOGLE_MAPS_SERVER_API_KEY` | خريطة وGeocoding | يتطلب مراجعة قيود المفتاح ومصدره |
| التخزين | `HRB_S3_ENDPOINT`, `HRB_S3_BUCKET`, `HRB_S3_REGION`, `HRB_S3_ACCESS_KEY_ID`, `HRB_S3_SECRET_ACCESS_KEY` | المستندات والمرفقات | اختبر رفع/قراءة/حذف ملف تجريبي فقط |
| التنفيذ | `HRB_OWNER_EXECUTION_N8N_URL`, `HRB_OWNER_EXECUTION_N8N_TOKEN`, `HRB_OWNER_EXECUTION_ENABLED` | جسر التنفيذ المعتمد | يبقى معطلاً إن غاب اعتماد موثق |
| المسارات | `HRB_REPO_DIR`, `HRB_RELEASES_DIR`, `HRB_CURRENT_LINK`, `HRB_PREVIOUS_LINK`, `HRB_BACKUP_DIR`, `HRB_CANONICAL_BRANCH` | فصل النقل عن HRB705 | اختيارية؛ لها قيم HRB705 الافتراضية |

## ترتيب النقل

| الترتيب | الإجراء | شرط النجاح | ممنوع |
|---:|---|---|---|
| 1 | خذ نسخة PostgreSQL متسقة ونسخة Object Storage واحتفظ ببصماتهما | ملف النسخة موجود ومقروء | وضع أسرار في الملف أو Git |
| 2 | جهز خادمًا جديدًا بالعزل الشبكي وPostgreSQL وNode وpnpm وReverse Proxy وTLS | فحص الحزم والخدمات محليًا | توجيه DNS بعدة قبل الفحص |
| 3 | استنسخ فرع `hrb-phase3-orchestration` وثبت commit محدد | `git rev-parse HEAD` يطابق SHA المقصود | بناء من `main` أو فرع بديل |
| 4 | حمّل البيئة من Secret Store أو ملفات محمية بصلاحية 600 | `RUNTIME_PREFLIGHT=PASS` | طباعة أي secret |
| 5 | استعد قاعدة البيانات أولًا إلى قاعدة قابلة للتصرف واختبر المخطط | جداول وترحيلات وعزل PASS | restore فوق إنتاج بلا نسخة قبلية |
| 6 | نفذ `deploy-canonical-safe.sh` على الهدف بعد نجاح الاختبارات | Health وrelease SHA وrollback path PASS | تجاوز الترحيلات أو اختبارات العقد |
| 7 | نفذ smoke داخليًا ثم OAuth وMaps وRBAC من النطاق الجديد | أدلة واجهة وخادم مستقلة | اعتبار HTTP 200 كافيًا |
| 8 | حوّل DNS/Proxy فقط بعد القبول النهائي | HTTPS وCookie domain وCORS صحيحة | حذف البيئة القديمة |

## Backup وRestore

استخدم السكربتات الكنسية الموجودة في `scripts/`:

```bash
# على المصدر فقط؛ ينشئ backup PostgreSQL بصيغة custom ولا يطبع رابط الاتصال.
sudo /opt/hrb-engine/scripts/hrb-backup-postgres.sh /var/backups/hrb

# على هدف قابل للتصرف فقط؛ يتطلب اسم DB يبدأ بـ hrb_restore_.
HRB_RESTORE_CONFIRM=DISPOSABLE \
  /opt/hrb-engine/scripts/hrb-restore-postgres-disposable.sh \
  /var/backups/hrb/hrb-postgres-YYYYMMDDTHHMMSSZ.dump hrb_restore_acceptance
```

بعد الاستعادة القابلة للتصرف، شغل:

```bash
DATABASE_URL="postgresql://.../hrb_restore_acceptance" pnpm test --run
pnpm check
pnpm build
```

لا تستخدم سكربت الاستعادة على اسم قاعدة إنتاج، ولا تفعّل الموصلات الحساسة بعد الاستعادة تلقائيًا.

## Rollback

يحتفظ `deploy-canonical-safe.sh` بالرابطين `HRB_CURRENT_LINK` و`HRB_PREVIOUS_LINK`. عند فشل قبول التطبيق بعد النشر، تكون العودة تطبيقية فقط إلى الإصدار السابق بعد التحقق من أن فشل الترحيل لم يغير قاعدة البيانات؛ لا يحذف السكربت قاعدة الإنتاج ولا يستعيدها تلقائيًا.

```bash
# مثال مسار عودة تطبيقي، ينفذ فقط من مشرف الخادم بعد تحديد target السابق.
sudo ln -sfn "$(readlink -f "$HRB_PREVIOUS_LINK")" "$HRB_CURRENT_LINK"
sudo systemctl restart hrb-platform hrb-frontend
```

## فحص ما بعد النقل

| الفحص | دليل مطلوب |
|---|---|
| الإصدار | `/api/version` يعيد SHA الهدف لا واجهة HTML |
| الصحة | `/api/health` يعيد JSON من الخادم |
| قاعدة البيانات | `hrb705-readonly-readiness.sh` يعيد `DB_CONNECTION=PASS` و`TENANT_ISOLATION_CHECK=PASS` |
| API المحمي | غير المصرح = 401؛ المسار المصرح له يتطلب دورًا صحيحًا |
| التخزين | رفع/قراءة/حذف ملف اختبار غير حساس |
| NATS | فحص خدمة ورسائل صحة دون إرسال عملية عمل |
| OAuth | callback وstate/session، دون تسريب token |
| Maps | نتيجة حقيقية من المسار المخصص، أو `BLOCKED_EXTERNAL` صريحة |
| بيانات حقيقية | تبقى مغلقة حتى البوابات الثلاث الخارجية والعزل |

## النتيجة الصحيحة عند عدم اكتمال موصل خارجي

يسجل الموصل كـ`BLOCKED_EXTERNAL` أو `AUTH_REQUIRED` حسب الدليل، ولا يعرض على أنه متصل. لا يمنع ذلك نقل Core أو استعادة قاعدة البيانات أو إجراء فحوص العزل المعزولة.
