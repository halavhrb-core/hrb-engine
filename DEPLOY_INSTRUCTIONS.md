# تشغيل واجهة HRB الأصلية على الخادم

هذه التعليمات تشغّل واجهة React/Vite الموجودة في هذا المستودع فقط. لا تنشئ
Backend أو PostgreSQL أو Supabase بديلة، ولا تلمس SSH أو DNS أو Tailscale أو
Docker volumes.

## المصدر المعتمد

- المستودع: `halavhrb-core/hrb-engine`
- الفرع: `refactor/enterprise-erp-layout`
- مسار الخادم: يحقن كمتغير محمي `HRB_SOURCE_DIR`
- Frontend: `http://127.0.0.1:3000`
- Backend الحالي: يحقن كمتغير محمي `VITE_PROXY_TARGET`

المشروع يستخدم `pnpm@10.4.1` وملف `pnpm-lock.yaml`. لا تستخدم `npm install`.
ويجب حقن المضيف العام الموثوق في `VITE_ALLOWED_HOSTS` من بيئة الخادم؛ لا
يُحفظ عنوان الخادم الفعلي داخل المستودع العام.

## بوابة التنفيذ

كل أمر على الخادم يمر عبر:

```bash
hrbctl run "COMMAND"
```

بعد وجود المصدر الصحيح داخل المسار المعتمد، يكون أمر البناء والتشغيل:

```bash
hrbctl run 'test -n "$HRB_SOURCE_DIR" && cd "$HRB_SOURCE_DIR" && corepack pnpm@10.4.1 install --frozen-lockfile && docker compose config && docker compose up -d --build hrb-frontend'
```

هذا الأمر يبني خدمة `hrb-frontend` وحدها، ويمرر طلبات `/api` و`/health`
و`/ready` إلى Backend الحالي على المنفذ `8081`.

## التحقق

```bash
hrbctl run "curl -fsS http://127.0.0.1:3000/ >/dev/null && curl -fsS http://127.0.0.1:3000/health"
```

الرابط المتوقع بعد نجاح التحقق:

`http://<HRB_PUBLIC_HOST>:3000/`

لا تعتبر الواجهة ناجحة إذا كان المنفذ `3000` لا يعيد HTML أو إذا فشل
`/health`. ولا يُستخدم `docker compose down -v` في أي حالة.
