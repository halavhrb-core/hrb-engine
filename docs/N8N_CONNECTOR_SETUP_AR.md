# تشغيل PostgreSQL وRedis عبر الموصلات أو n8n

## الخلاصة

الأمر الأخير `docker-compose -f docker-compose.dev.yml up -d` لا يمكن تنفيذه من داخل هذه البيئة الحالية لأن أداة Docker غير مثبتة هنا. لا يستطيع n8n وحده إنشاء حاويات PostgreSQL وRedis إذا لم يكن هناك محرك Docker يعمل على جهازك أو على VPS. الحل الصحيح هو أحد مسارين:

1. تشغيل الأمر محلياً على جهاز يحتوي Docker Desktop أو Docker Engine.
2. تشغيله على VPS عبر n8n أو موصل SSH/CI يتصل بخادم يحتوي Docker.

## لماذا لم يكتمل الأمر من هنا؟

هذه البيئة تملك ملفات المشروع فقط، لكنها لا تحتوي Docker أو `docker-compose`. لذلك يفشل الأمر قبل قراءة ملف `docker-compose.dev.yml`. n8n أيضاً يحتاج مكان تشغيل مستقل، ثم يحتاج صلاحية تنفيذ أوامر على خادم Docker عبر SSH أو GitHub Actions أو Docker API.

## مسار n8n المقترح

استخدم n8n كطبقة أتمتة وتشغيل، وليس كبديل عن Docker. التدفق المقترح:

```text
Manual Trigger / Webhook
  -> SSH: cd /path/to/hrb-engine
  -> SSH: git pull
  -> SSH: docker compose -f docker-compose.dev.yml up -d
  -> SSH: docker compose -f docker-compose.dev.yml ps
  -> HTTP Request: GET http://localhost:3000/api/health أو http://localhost:8000/api/health حسب الخادم العامل
  -> إشعار WhatsApp/Email بالنتيجة
```

## تشغيل n8n محلياً أو على VPS

أضفت ملفاً اختيارياً باسم `docker-compose.n8n.dev.yml` لتشغيل n8n نفسه عندما يتوفر Docker:

```bash
docker compose -f docker-compose.n8n.dev.yml up -d
```

بعد التشغيل افتح:

```text
http://localhost:5678
```

ثم أنشئ Workflow يحتوي عقدة SSH تنفذ الأمر في الخادم الحقيقي:

```bash
cd /path/to/hrb-engine && docker compose -f docker-compose.dev.yml up -d
```

## المتطلبات الآمنة قبل التنفيذ عبر n8n

- خادم VPS يحتوي Docker وDocker Compose plugin.
- مستخدم SSH محدود الصلاحيات، ويفضل أن يملك صلاحية تشغيل Docker فقط للمجلد المطلوب.
- عدم تخزين كلمات مرور الإنتاج داخل workflow كنص صريح؛ استخدم Credentials في n8n.
- استخدام مفتاح `N8N_ENCRYPTION_KEY` قوي وثابت قبل إدخال أي credentials.
- تشغيل n8n خلف HTTPS عند استخدامه خارج الجهاز المحلي.

## القرار العملي للمنصة

بالنسبة إلى HRB / برق غيث، n8n يكون إضافة تشغيلية مؤقتة لأتمتة النشر والتكاملات، وليس جزءاً من النواة. النواة تبقى مسؤولة عن الهوية، العزل، التوزيع، والسياسة فقط. أي workflow في n8n يجب أن يتصل عبر Socket أو API مصرح، ولا يتجاوز عزل tenant أو قواعد الأدلة.
