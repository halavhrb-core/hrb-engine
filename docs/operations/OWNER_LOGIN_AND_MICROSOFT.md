# دخول المالك ببريده الخاص، ومتطلبات إعداد Microsoft

## 1. دخول المالك — جاهز، ويعمل بأدلة تنفيذية

صفحة الدخول أصبحت تعرض **مسارين**: زر Microsoft عندما يكون جاهزاً، ونموذج
«دخول المالك المباشر» ببريد وكلمة سر. سابقاً كان Microsoft هو المسار الوحيد، فحين
رفض Microsoft سر التطبيق لم يبقَ أي باب للدخول — وهو ما ظهر في صورة المالك.

### كيف يعيّن المالك كلمة سره بنفسه

كلمة السر **لا تُرسل في المحادثة ولا تُطبع في أي تقرير**. تُعيَّن على الخادم الذي
يملك قاعدة البيانات بأمر واحد:

```bash
node scripts/provision-owner-credential.mjs --email <بريد-المالك> --stdin
```

خيار `--stdin` يقرأ كلمة السر من الإدخال القياسي بلا إظهارها، فلا تظهر في
`history` ولا في `ps` ولا في تسجيل شاشة. الحد الأدنى 12 محرفاً.

وللتدوير لاحقاً: نفس الأمر يُعيد الكتابة على الاعتماد ويصفّر عدّاد المحاولات
الفاشلة وقفل الحساب.

### ثم ربط الحساب بالمنشأة

الحساب وحده لا يكفي: بوابة البيانات القانونية تشترط عضوية ومنشأة مقبولة.

```bash
node scripts/provision-tenant.mjs \
  --tenant burq-ghaith \
  --name 'شركة برق غيث اللوجستية' \
  --owner <بريد-المالك> \
  --approved-by 'HRB Platform Owner'
```

### الأدلة التنفيذية المسجَّلة

| الخطوة | النتيجة الفعلية |
|---|---|
| تعيين كلمة السر عبر `--stdin` | `owner credential created as admin`, `role: admin` |
| رفض كلمة سر قصيرة | `password must be at least 12 characters` |
| الدخول ببريد المالك | `{"ok":true,"role":"admin","redirectTo":"/admin/platform"}` |
| الجلسة تُعرِّف المالك | `auth.me` يُعيد `loginMethod:"password"`, `role:"admin"` |
| قبل ربط المنشأة | `403 FORBIDDEN` — «لا توجد مؤسسة مفعلة وآمنة مرتبطة بهذا الحساب» |
| بعد ربط المنشأة | `LEGAL DATA GATE: OPEN` |
| بيانات حقيقية | `inventory.getStats` → 1 صنف، 28 وحدة، 37,800 قيمة |
| بيانات حقيقية | `inventory.listWarehouses` → «مستودع السلي الرئيسي» (`SULAY-01`) |
| بريد مجهول أو كلمة سر خطأ | `401 INVALID_CREDENTIALS` — **متطابقتان حرفياً**، فلا تعداد للحسابات |

البوابات: `pnpm check` صفر أخطاء · **226/226** اختبار على PostgreSQL بمخطط كامل.

> ملاحظة صريحة: كل ما سبق أُثبت على خادم بُني من هذا الفرع، **لا على hrb.it.com**.
> النطاق ما زال غير مستجيب لسبب خارج الكود (مسجّل النطاق Namecheap تحت الصيانة،
> وحصة n8n للنشر نافدة).

## 2. متطلبات إعداد Microsoft — للعرض فقط، بلا أي كتابة

لم أُنشئ أي تطبيق Microsoft ولا سراً ولا مستأجراً، ولم أكتب شيئاً في إعداد
المزود. هذا جرد لما يطلبه الكود حرفياً.

### أين تقرأ المنصة الإعداد

`server/routers/msOAuth.ts` → `getProvider()`:

```sql
SELECT id, client_id, tenant_azure_id, redirect_uri, scopes, is_enabled,
       allow_personal_accounts, allow_org_accounts
FROM oauth_providers
WHERE tenant_id = ${ENV.defaultTenantId} AND provider = 'microsoft'
LIMIT 1
```

غياب هذا الصف تماماً هو ما يُنتج `MISSING_CONFIGURATION` الظاهر في الصورة.

### الحقول المطلوبة

| الحقل | مصدره المتوقع | الحالة الآن | آمن للعرض؟ | الإجراء |
|---|---|---|---|---|
| `tenant_id` | `ENV.defaultTenantId` (مفتاح المستأجر داخل HRB، لا Azure) | مضبوط | نعم | لا شيء |
| `client_id` | Azure App Registration، أو `ENV.microsoftClientId` الذي يُقدَّم عليه | **غير مسجَّل** | نعم (معرّف عام) | مطلوب من المالك |
| `tenant_azure_id` | Directory (tenant) ID من Azure | **غير مسجَّل** | نعم | مطلوب من المالك |
| `redirect_uri` | يجب أن يطابق `ENV.publicAppUrl` | **غير مسجَّل** | نعم | مطلوب من المالك |
| `scopes` | يجب أن تتضمن `openid` و`profile` و`email` | **غير مسجَّل** | نعم | مطلوب |
| `is_enabled` | قرار إداري | **غير مسجَّل** | نعم | مطلوب |
| `allow_personal_accounts` / `allow_org_accounts` | واحد منهما على الأقل مُفعَّل | **غير مسجَّل** | نعم | مطلوب |
| سر التطبيق | متغير بيئة الخادم فقط، لا قاعدة بيانات | مرفوض من Microsoft (`AADSTS7000215` → `INVALID_CLIENT_SECRET`) | **لا** | يُدخله المالك على الخادم |

### مسار العودة (Redirect URI)

الكود لا يخزّن نصاً ثابتاً: المُدقِّق يشترط أن يطابق `redirect_uri` المسجَّل قيمة
`ENV.publicAppUrl` للخادم نفسه، ويُصدر `INVALID_REDIRECT_URI` عند الاختلاف.

| البند | القيمة |
|---|---|
| ما يتوقعه HRB | `${ENV.publicAppUrl}` + مسار استدعاء Microsoft |
| ما هو مسجَّل حالياً | **لا شيء** — الصف غائب كلياً |
| الحكم | **MISMATCH بحكم الغياب** |

**لذلك أتوقف هنا ولا أكتب شيئاً**، كما طلبت: لا يمكن التحقق من تطابق مسار العودة
قبل أن يوجد إعداد نُقارنه به، والسر مفقود على أي حال.

### المسار الرسمي للتسجيل — موجود ولا يحتاج كتابة يدوية في قاعدة الإنتاج

`client/src/pages/settings/MicrosoftOAuthPage.tsx` على المسار
`/settings/microsoft-oauth`، مدعوماً بإجراءات إدارية في `msOAuth.ts`. يفتحه
المالك بعد دخوله بكلمة سره ويُدخل `client_id` و`tenant_azure_id` و`redirect_uri`
والنطاقات وأنواع الحسابات. **سر التطبيق وحده** يوضع في بيئة الخادم لا في الواجهة.

وللتحقق من السر قبل التفعيل، دون تدفق مستخدم كامل:

```bash
node scripts/verify-microsoft-credential.mjs
```

يُصنِّف الرفض بدقة: `INVALID_CLIENT_SECRET` أو `TENANT_NOT_FOUND` أو
`APP_NOT_FOUND`، ولا يطبع أي سر.

## 3. ما لا يزال محجوباً — وليس في الكود

| الحاجب | الدليل | ما يفتحه |
|---|---|---|
| `hrb.it.com` لا يستجيب | `522` من نقطتي فحص اجتازتا اختبار تحكم | صيانة Namecheap / لوحة المزود |
| النشر لا يبدأ | التنفيذ 26962 → `Execution limit reached` | رفع حصة n8n أو تشغيل يدوي أو SSH |
| Microsoft معطّل | `AADSTS7000215` | سر تطبيق صالح يُدخله المالك |
