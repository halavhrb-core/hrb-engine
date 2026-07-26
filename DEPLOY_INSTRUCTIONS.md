# تعليمات النشر على السيرفر — HRB ENGINE V6.1

## المتطلبات
- سيرفر Linux (Ubuntu 22.04+)
- Docker + Docker Compose
- 4GB RAM minimum
- IP: 209.74.88.63

## خطوات النشر

```bash
# 1. الانتقال لمجلد العمل
cd /opt/hrb-stack/hrb-unified-v7

# 2. سحب الكود من GitHub
git clone https://github.com/halavhrb-core/hrb-frontend.git .
git checkout hrb-phase3-orchestration

# 3. سحب Backend أيضاً
cd .. && git clone https://github.com/halavhrb-core/hrb-backend.git
cd hrb-backend && git checkout hrb-phase3-orchestration
cd ../hrb-unified-v7

# 4. تعديل .env.production (اختياري — القيم الافتراضية جاهزة)
nano .env.production

# 5. بناء وتشغيل كل الخدمات
docker compose up -d --build

# 6. التحقق من التشغيل
docker ps
curl http://localhost:3000
```

## الروابط بعد النشر
- الواجهة: http://209.74.88.63:3000
- Backend API: http://209.74.88.63:8000/api/v1
- Supabase Studio: http://209.74.88.63:8000

## إعدادات SMTP (لتفعيل OTP الحقيقي)
أضف في `.env.production`:
```
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
```

## إعادة التشغيل
```bash
docker compose restart
```

## مسح البيانات وإعادة البناء
```bash
docker compose down -v
docker compose up -d --build
```

