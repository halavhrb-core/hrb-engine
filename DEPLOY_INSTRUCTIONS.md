# تشغيل واجهة HRB الأصلية على الخادم

هذه التعليمات تشغّل واجهة React/Vite الموجودة في هذا المستودع فقط. لا تنشئ
Backend أو PostgreSQL أو Supabase بديلة، ولا تلمس SSH أو DNS أو Tailscale أو
Docker volumes.

## المصدر المعتمد

- المستودع: `halavhrb-core/hrb-engine`
- الفرع: `refactor/enterprise-erp-layout`
- مسار الخادم: `/opt/hrb-ui-lab/site/source`
- Frontend: `http://127.0.0.1:3000`
- Backend الحالي: `http://127.0.0.1:8081`

المشروع يستخدم `pnpm@10.4.1` وملف `pnpm-lock.yaml`. لا تستخدم `npm install`.

## بوابة التنفيذ

كل أمر على الخادم يمر عبر:

```bash
hrbctl run "COMMAND"
```

بعد وجود المصدر الصحيح داخل المسار المعتمد، يكون أمر البناء والتشغيل:

```bash
hrbctl run "cd /opt/hrb-ui-lab/site/source && corepack pnpm@10.4.1 install --frozen-lockfile && docker compose config && docker compose up -d --build hrb-frontend"
```

هذا الأمر يبني خدمة `hrb-frontend` وحدها، ويمرر طلبات `/api` و`/health`
و`/ready` إلى Backend الحالي على المنفذ `8081`.

## التحقق

```bash
hrbctl run "curl -fsS http://127.0.0.1:3000/ >/dev/null && curl -fsS http://127.0.0.1:3000/health"
```

الرابط المتوقع بعد نجاح التحقق:

`http://209.74.88.63:3000/`

لا تعتبر الواجهة ناجحة إذا كان المنفذ `3000` لا يعيد HTML أو إذا فشل
`/health`. ولا يُستخدم `docker compose down -v` في أي حالة.
