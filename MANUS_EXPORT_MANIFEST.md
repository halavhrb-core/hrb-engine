# MANUS_EXPORT_MANIFEST.md

## معلومات السيرفر الحقيقي

| البيان | القيمة |
|--------|--------|
| IP | `209.74.88.63` |
| المنفذ الرئيسي (Caddy) | `8081` |
| رابط المنصة | `http://209.74.88.63:8081` |
| PostgreSQL | `127.0.0.1:5432` (داخلي) |
| Redis | `127.0.0.1:6379` (داخلي) |
| NATS (JetStream) | `127.0.0.1:4222` (داخلي) |
| NATS Monitoring | `127.0.0.1:8222` (داخلي) |

## تاريخ التصدير
2026-07-31T12:00:00Z (UTC)

## اسم الفرع
`manus/full-working-export-hrb`

## آخر Commit
سيُحدَّث بعد الرفع.

---

## البنية المعمارية

```
┌─────────────────────────────────────────────────────────────┐
│                    209.74.88.63:8081                         │
│                      (Caddy)                                │
├─────────────────────────────────────────────────────────────┤
│                         │                                   │
│         ┌───────────────┴───────────────┐                   │
│         ▼                               ▼                   │
│   hrb-frontend:3000              hrb-python-backend:8000    │
│   (React + tRPC)                 (FastAPI + SQLAlchemy)     │
│         │                               │                   │
│         └───────────────┬───────────────┘                   │
│                         │                                   │
│              ┌──────────┼──────────┐                        │
│              ▼          ▼          ▼                        │
│        PostgreSQL    Redis      NATS                        │
│         :5432       :6379      :4222                        │
└─────────────────────────────────────────────────────────────┘
```

## المجلدات الرئيسية

```
/
├── client/                    ← Frontend React 19 + Vite + Tailwind 4
│   └── src/
│       ├── pages/             ← صفحات المنصة (15+ صفحة)
│       ├── components/        ← مكونات UI (shadcn/ui)
│       ├── contexts/          ← React Contexts (Auth, Theme)
│       ├── hooks/             ← Custom hooks
│       └── lib/               ← tRPC client + utilities
├── server/                    ← Backend Express + tRPC 11
│   ├── _core/                 ← Framework (OAuth, context, Vite bridge)
│   ├── auth/                  ← Authentication (OTP, JWT, RBAC)
│   ├── routers/               ← tRPC routers (shipments, trips, drivers, etc.)
│   └── integrations/          ← GPS, insurance, ZATCA, WhatsApp (stubs)
├── shared/                    ← Shared types and constants
├── drizzle/                   ← Database schema and migrations (TiDB/MySQL)
├── python-backend/            ← FastAPI Python Backend
│   ├── app/                   ← Main app (API, models, services, RBAC, audit)
│   ├── tests/                 ← pytest tests (20 passing)
│   ├── platforms/             ← Multi-platform configs (9 sectors)
│   ├── docs/                  ← Architecture and governance docs
│   ├── Dockerfile             ← Production image
│   ├── docker-compose.prod.yml ← Production compose (full stack)
│   ├── Caddyfile              ← Reverse proxy (port 8081)
│   └── requirements.txt       ← Python deps (pinned)
├── docker-compose.yml         ← Unified production compose (root)
├── Dockerfile                 ← Node.js frontend image
├── package.json               ← Node.js dependencies
├── pnpm-lock.yaml             ← Lock file
└── .env.example               ← Environment template (NO secrets)
```

---

## طريقة النشر على السيرفر

### الخطوة 1: سحب الكود
```bash
git clone --branch manus/full-working-export-hrb --single-branch \
  https://github.com/halavhrb-core/hrb-engine.git /opt/hrb
cd /opt/hrb
```

### الخطوة 2: إعداد المتغيرات
```bash
cp .env.example .env
# تعبئة القيم الحقيقية في .env
```

### الخطوة 3: تشغيل الخدمات
```bash
docker compose up -d
```

### الخطوة 4: التحقق
```bash
# فحص الصحة
curl http://localhost:8081/health/python
# فحص الواجهة
curl -I http://localhost:8081/
# فحص NATS
curl http://localhost:8222/healthz
```

---

## المنافذ المطلوبة

| المنفذ | الخدمة | الوصول |
|--------|--------|--------|
| 8081 | Caddy (reverse proxy) | عام (public) |
| 3000 | Node.js Frontend + tRPC | داخلي (internal) |
| 8000 | Python FastAPI | داخلي (internal) |
| 5432 | PostgreSQL | localhost فقط |
| 6379 | Redis | داخلي (internal) |
| 4222 | NATS (JetStream) | localhost فقط |
| 8222 | NATS Monitoring | localhost فقط |

---

## توجيه الطلبات (Caddy Routing)

| المسار | الوجهة |
|--------|--------|
| `/*` (افتراضي) | `hrb-frontend:3000` (React + tRPC) |
| `/api/v2/*` | `hrb-python-backend:8000` (FastAPI) |
| `/health/python` | `hrb-python-backend:8000/health` |

---

## ما تم استبعاده (لا يُرفع إلى Git)

| الملف/المجلد | السبب |
|--------------|-------|
| `.env` | أسرار حقيقية |
| `.env.local` / `.env.production` | أسرار |
| `node_modules/` | قابل لإعادة التثبيت |
| `dist/` / `build/` | مخرجات بناء |
| `__pycache__/` | ملفات مترجمة |
| `.manus-logs/` | سجلات مؤقتة |

---

## تأكيد البيانات الاختبارية

- لا بيانات عملاء حقيقيين
- لا مفاتيح API حقيقية
- لا كلمات مرور حقيقية في الكود
- حساب المعاينة: `preview@hrb.local` (اختبار فقط)
- التكاملات الخارجية (ZATCA, GPS, دفع): معطلة عمداً (`ZATCA_ENABLED=false`)

---

## المجلدات غير الموجودة (لم تُبنَ بعد)

- `kernel/` — لم يُنشأ
- `ops_room/` — لم يُنشأ
- `bridges/grpc/` — لم يُنشأ
- `bridges/nats/` — لم يُنشأ
- `bridges/arrow/` — لم يُنشأ

---

## الاختبارات

| المشروع | عدد الاختبارات | النتيجة |
|---------|---------------|---------|
| hrb-engine (TypeScript/Vitest) | 24 | PASSED |
| python-backend (pytest) | 20 | PASSED |
| TypeScript Compiler | - | 0 errors |
| Ruff (Python linter) | - | 0 errors |
| Bandit (security) | - | 0 issues |

---

## ملاحظات مهمة

1. **لم يتم لمس السيرفر** — هذا التحديث على GitHub فقط
2. نسخة Manus لا تزال تعمل على رابط المعاينة المؤقت
3. الفرع مستقل — لا يُدمج في `main`
4. النشر الفعلي يتطلب أمراً صريحاً في مهمة مستقلة
