# MANUS_EXPORT_MANIFEST.md

## تاريخ التصدير
2026-07-26T22:00:00Z (UTC)

## اسم الفرع
`manus/full-working-export-hrb`

## آخر Commit
14f435d02aab17952da2c4afbab050c80480ee66

## المجلدات الرئيسية

```
hrb-export/
├── client/                    ← Frontend React 19 + Vite + Tailwind 4
│   ├── src/
│   │   ├── pages/            ← صفحات المنصة (Dashboard, Logistics, Retail, HR, etc.)
│   │   ├── components/       ← مكونات UI مشتركة (shadcn/ui)
│   │   ├── contexts/         ← React Contexts (Auth, Theme, etc.)
│   │   ├── hooks/            ← Custom hooks
│   │   └── lib/              ← tRPC client + utilities
│   └── public/               ← Static assets (favicon, robots.txt)
├── server/                    ← Backend Express + tRPC 11
│   ├── _core/                ← Framework plumbing (OAuth, context, Vite bridge)
│   ├── auth/                 ← Authentication (OTP, JWT, sessions)
│   ├── routers/              ← tRPC routers (logistics, retail, HR, etc.)
│   └── integrations/         ← External service integrations
├── shared/                    ← Shared types and constants (frontend + backend)
├── drizzle/                   ← Database schema and migrations (TiDB/MySQL)
├── python-backend/            ← FastAPI Python Backend
│   ├── app/                  ← Main application code
│   │   ├── api/              ← API routers (health, auth, CRUD)
│   │   ├── core/             ← Config, security, constants
│   │   ├── db/               ← Database session and models
│   │   ├── models/           ← SQLAlchemy models
│   │   ├── schemas/          ← Pydantic schemas
│   │   └── services/         ← Business logic (audit, RBAC, approval)
│   ├── tests/                ← pytest tests (20 passing)
│   ├── scripts/              ← Utility scripts
│   ├── docs/                 ← Architecture and governance docs
│   ├── platforms/            ← Multi-platform configs (logistics, farm, grocery, etc.)
│   ├── migrations/           ← PostgreSQL migrations
│   ├── Dockerfile            ← Production Docker image
│   ├── docker-compose.yml    ← Dev environment (PostgreSQL + Redis)
│   ├── docker-compose.prod.yml ← Production environment
│   ├── Caddyfile             ← Reverse proxy config
│   └── requirements.txt      ← Python dependencies (pinned)
├── patches/                   ← pnpm patches
├── package.json               ← Node.js dependencies
├── pnpm-lock.yaml             ← Lock file
├── vite.config.ts             ← Vite configuration
├── docker-compose.yml         ← Dev compose (Node.js app)
└── .env.example               ← Environment variables template (NO secrets)
```

## طريقة التشغيل محلياً

### Frontend + Backend (Node.js/TypeScript)
```bash
# 1. Install dependencies
pnpm install

# 2. Copy environment template
cp .env.example .env
# Fill in real values in .env

# 3. Generate and apply database migrations
pnpm db:push

# 4. Start development server
pnpm dev
# Server runs on http://localhost:3000
```

### Python Backend (FastAPI)
```bash
cd python-backend/

# 1. Install dependencies
pip install -r requirements.txt

# 2. Start PostgreSQL + Redis
docker compose up -d

# 3. Apply migrations
psql -U hrb -d hrb_db -f migrations/001_initial_schema.sql

# 4. Start server
uvicorn app.main:app --host 0.0.0.0 --port 8001
# Health: http://localhost:8001/health
# Docs: http://localhost:8001/docs (OpenAPI)
```

### Production Deployment
```bash
cd python-backend/

# 1. Prepare server
bash 00-server-prep.sh

# 2. Generate secrets
bash 01-gen-secrets.sh

# 3. Deploy with Docker Compose
bash deploy.sh
```

## المنافذ المطلوبة

| المنفذ | الخدمة |
|--------|--------|
| 3000 | Frontend + tRPC Backend (Node.js) |
| 8001 | Python FastAPI Backend |
| 5432 | PostgreSQL |
| 6379 | Redis |
| 443 | Caddy (HTTPS reverse proxy - production) |
| 80 | Caddy (HTTP redirect - production) |

## ما تم استبعاده بسبب الأسرار

| الملف/المجلد | السبب |
|--------------|-------|
| `.env` | يحتوي مفاتيح API وكلمات مرور حقيقية |
| `.env.local` | متغيرات بيئة محلية |
| `.env.production` | أسرار الإنتاج |
| `node_modules/` | تبعيات قابلة لإعادة التثبيت |
| `dist/` / `build/` | مخرجات بناء مؤقتة |
| `__pycache__/` | ملفات Python المترجمة |
| `.manus-logs/` | سجلات التطوير المؤقتة |
| `client/public/__manus__/` | ملفات Manus الداخلية |

## تأكيد أن البيانات اختبارية فقط

**تأكيد:** جميع البيانات الموجودة في هذا التصدير هي بيانات اختبار موسومة بوضوح.
- لا توجد بيانات عملاء حقيقيين
- لا توجد مفاتيح API حقيقية
- لا توجد كلمات مرور حقيقية
- حساب المعاينة: `preview@hrb.local` (اختبار فقط)
- لم يتم ربط أي خدمات خارجية حقيقية (ZATCA, GPS, دفع)

## المجلدات غير الموجودة

المجلدات التالية **غير موجودة** في هذا التصدير (لم تُبنَ بعد):
- `kernel/` — لم يُنشأ
- `ops_room/` — لم يُنشأ
- `bridges/grpc/` — لم يُنشأ
- `bridges/nats/` — لم يُنشأ
- `bridges/arrow/` — لم يُنشأ

## الاختبارات

| المشروع | عدد الاختبارات | النتيجة |
|---------|---------------|---------|
| hrb-engine (TypeScript/Vitest) | 24 | PASSED |
| python-backend (pytest) | 20 | PASSED |
| TypeScript Compiler | - | 0 errors |

## ملاحظات

- نسخة Manus **لم تُحذف** — لا تزال تعمل على رابط المعاينة
- هذا التصدير مخصص للنقل إلى الخادم الحقيقي
- لا يتم دمجه في `main` — يبقى في فرع مستقل
