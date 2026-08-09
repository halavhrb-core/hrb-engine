# ثابت عمل HRB705

لا يقبل أي اقتراح أو أمر أو كود لا يخدم الهدف الأخير:

توحيد منصة HRB الأصلية على الخادم `/opt/hrb-ui-lab/site/source` وتجهيزها للربط الحقيقي الآمن.

## الممنوع

- إنشاء مشروع جديد.
- إنشاء واجهة بديلة.
- إنشاء Flask app.
- استخدام SQLite أو MySQL.
- حذف ملفات أو Docker volumes.
- `docker compose down -v`.
- `force push`.
- الدفع إلى `main` أو `master`.
- طباعة `.env` أو الأسرار.
- لمس SSH أو DNS أو Tailscale.
- استخدام `admin/123456`.
- عرض بيانات وهمية كحقيقية.
- تفعيل ZATCA أو الدفع أو GPS الحقيقي قبل الاعتماد.

## المعتمد

- منصة HRB الأصلية فقط.
- PostgreSQL.
- Redis.
- Backend الحالي.
- Frontend الحالي.
- Docker Compose الحالي.
- OpenBao/Vault للأسرار.
- n8n للتكاملات.
- RBAC.
- Tax Engine.
- Pricing Engine.
- Live Invoicing.
- Backup.
- Staging/Dark Launch.
- Stress Testing.
- Cost Optimization.

## الشاشات الثمانية

1. Logistics
2. Supermarket
3. Spare Parts
4. Service Offices
5. Manufacturing
6. Agriculture
7. E-Commerce
8. Next-Gen Hub

## بوابة التنفيذ

أي تنفيذ على الخادم يجب أن يمر عبر:

`hrbctl run "COMMAND"`

ويعامل ملف `ops/hrb705-final-runtime-readiness.sh` كله بوصفه أمرًا واحدًا خاضعًا لهذه البوابة. يمنع تشغيله مباشرة أو عبر قناة موازية.

الهدف ليس التمدد، بل إكمال الأساسيات، تثبيت الرابط والدومين على آخر تحديث دون تعديل DNS، منع التسرب والكسر، وتجهيز المنصة للربط الحقيقي وفق متطلبات المملكة العربية السعودية.
