# SCREEN_AND_ROUTE_INVENTORY — L99 Task 4/6

## الصفحات الموجودة (FOUND)

| المسار | الملف | الحالة | API مرتبط |
|--------|-------|--------|-----------|
| `/` | Dashboard.tsx | FOUND | /api/auth/stats |
| `/admin/platform` | PlatformOwner.tsx | FOUND | /api/integrations/status |
| `/admin/readiness` | ReadinessPage.tsx | FOUND | /api/admin/readiness |
| `/admin/audit` | AuditLog.tsx | FOUND — static data | MISSING |
| `/admin/users` | Users.tsx | FOUND | MISSING |
| `/admin/roles` | Roles.tsx | FOUND | MISSING |
| `/admin/tenants` | Tenants.tsx | FOUND | MISSING |
| `/logistics/*` | 9 pages | FOUND | PARTIAL |
| `/accounting/*` | 13 pages | FOUND | MISSING |
| `/hr/*` | 9 pages | FOUND | MISSING |
| `/crm/*` | 4 pages | FOUND | MISSING |
| `/retail/*` | 5 pages | FOUND | MISSING |
| `/projects/*` | 8 pages | FOUND | MISSING |
| `/monitoring/*` | 4 pages | FOUND | MISSING |
| `/warehouse/*` | 5 pages | FOUND | MISSING |
| `/inventory/*` | 6 pages | FOUND | MISSING |
| `/locations/*` | 6 pages | FOUND | MISSING |
| `/integrations` | IntegrationsDashboard.tsx | FOUND | /api/integrations/status |

## الصفحات المطلوبة للبنود 30-45 (MISSING → CREATE)

| المسار | الملف المستهدف | البند |
|--------|----------------|-------|
| `/owner/system/contexts` | ContextMapPage.tsx | 30 |
| `/owner/system/bridges` | BridgesPage.tsx | 31 |
| `/owner/system/contracts` | ContractsPage.tsx | 32 |
| `/owner/security/evidence` | EvidencePage.tsx | 33 |
| `/owner/system/schema-registry` | SchemaRegistryPage.tsx | 34 |
| `/owner/security/sensitive-data` | SensitiveDataPage.tsx | 35 |
| `/owner/reliability/dlq` | DLQPage.tsx | 36 |
| `/owner/system/ilm` | ILMPage.tsx | 37 |
| `/owner/reliability/simulation` | SimulationPage.tsx | 38 |
| `/owner/reliability/formal-verification` | FormalVerificationPage.tsx | 39 |
| `/owner/reliability/chaos` | ChaosPage.tsx | 41 |
| `/owner/security/kernel` | KernelSecurityPage.tsx | 42 |
| `/owner/security/tee` | TEEPage.tsx | 43 |
| `/owner/security/attestation` | AttestationPage.tsx | 44 |
| `/owner/security/pqc` | PQCPage.tsx | 45 |
| `/owner` | OwnerDashboard.tsx | 30-45 hub |

## تنظيم Owner Dashboard (Progressive Disclosure)

```
Owner Dashboard
├── System
│   ├── Architecture / Contexts (30)
│   ├── Bridges (31)
│   ├── Contracts (32)
│   ├── Schema Registry (34)
│   └── ILM (37)
├── Security
│   ├── Evidence (33)
│   ├── Sensitive Data (35)
│   ├── Kernel / eBPF (42)
│   ├── TEE / Attestation (43, 44)
│   └── PQC Readiness (45)
├── Reliability
│   ├── DLQ (36)
│   ├── Simulation (38)
│   ├── Formal Verification (39)
│   └── Chaos (41)
└── Evidence
    └── Audit Timeline (33)
```
*** Add File: /tmp/hrb-l99/repo/docs/l99/task-04/DESIGN_SYSTEM_INVENTORY.md
# DESIGN_SYSTEM_INVENTORY — L99 Task 4/6

## الحالة الراهنة لنظام التصميم

### Design Tokens (FOUND — OKLCH)

| Token | القيمة الحالية | الحالة |
|-------|---------------|--------|
| --primary | oklch(0.45 0.22 264) — أزرق HRB | ✅ موجود |
| --background | oklch(1 0 0) — أبيض | ✅ موجود |
| --foreground | oklch(0.15 0.01 260) — داكن | ✅ موجود |
| --radius | 0.75rem | ✅ موجود |
| --sidebar-primary | oklch(0.45 0.22 264) | ✅ موجود |
| Dark mode tokens | موجودة في .dark {} | ✅ موجود |

### Tokens المفقودة للبنود 30-45

| Token | الغرض | القيمة المقترحة |
|-------|-------|----------------|
| --status-active | Context ACTIVE | oklch(0.55 0.18 145) — أخضر |
| --status-limited | Context LIMITED | oklch(0.65 0.15 60) — برتقالي |
| --status-planned | Context PLANNED | oklch(0.55 0.1 264) — أزرق فاتح |
| --status-disabled | Context DISABLED | oklch(0.5 0.01 0) — رمادي |
| --status-error | DLQ/Chaos error | oklch(0.55 0.2 25) — أحمر |
| --status-warning | DLQ retry | oklch(0.65 0.15 60) — أصفر |
| --evidence-hash | Hash display | monospace font |
| --bridge-sync | gRPC bridge | oklch(0.45 0.22 264) |
| --bridge-async | NATS bridge | oklch(0.55 0.18 145) |
| --bridge-stream | Arrow Flight | oklch(0.55 0.15 300) |
| --bridge-legacy | HTTP legacy | oklch(0.5 0.08 60) |

### RTL/LTR
STATUS=FOUND — dir="rtl" في index.html، Tailwind RTL classes مستخدمة

### Responsive Breakpoints
STATUS=FOUND — Tailwind defaults (sm:640, md:768, lg:1024, xl:1280)

### Accessibility
STATUS=PARTIAL — focus states موجودة، ARIA labels ناقصة في بعض الصفحات

### Z-index Scale
STATUS=PARTIAL — z-[9999] للـ modals، لا يوجد scale رسمي

### Motion
STATUS=PARTIAL — tailwindcss-animate موجود، لا يوجد prefers-reduced-motion

## القرار
DECISION=EXTEND — أضف الـ tokens الناقصة في index.css، لا تستبدل الموجود
