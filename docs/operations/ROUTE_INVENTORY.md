# HRB Route Inventory — جرد الصفحات الرسمي
**Generated:** 2026-08-06 | **Idempotency Key:** HRB-REAL-WIRING-FULL-WRAP-20260806-V1

## التصنيفات:
- **ACTIVE_VERIFIED** — مربوطة بـ tRPC + DB + اختبارات
- **ACTIVE_UNVERIFIED** — مربوطة لكن بدون اختبار DB حي
- **PLACEHOLDER** — "In Development" أو بيانات وهمية
- **BLOCKED_CONNECTOR** — تحتاج PostgreSQL أو خدمة خارجية
- **HIDDEN_EXISTING** — موجودة في الكود لكن غير مربوطة في Navigation
- **DUPLICATE** — تكرار وظيفي

| المسار | الملف | التصنيف | ملاحظة |
|--------|-------|---------|--------|
| `/` | LandingPage | ACTIVE_VERIFIED | الصفحة الرئيسية |
| `/dashboard` | Dashboard | ACTIVE_UNVERIFIED | يعرض أصفاراً عند غياب DB |
| `/hub` | SectorHub | ACTIVE_VERIFIED | مركز القطاعات |
| `/sectors/logistics` | LogisticsSector | ACTIVE_UNVERIFIED | BLOCKED_CONNECTOR (DB) |
| `/sectors/accounting` | AccountingSector | ACTIVE_UNVERIFIED | BLOCKED_CONNECTOR (DB) |
| `/sectors/hr` | HRSector | ACTIVE_UNVERIFIED | BLOCKED_CONNECTOR (DB) |
| `/sectors/retail` | RetailSector | ACTIVE_UNVERIFIED | BLOCKED_CONNECTOR (DB) |
| `/sectors/inventory` | InventorySector | ACTIVE_UNVERIFIED | BLOCKED_CONNECTOR (DB) |
| `/sectors/projects` | ProjectsSector | ACTIVE_UNVERIFIED | BLOCKED_CONNECTOR (DB) |
| `/sectors/crm` | CRMSector | ACTIVE_UNVERIFIED | BLOCKED_CONNECTOR (DB) |
| `/sectors/monitoring` | MonitoringSector | ACTIVE_UNVERIFIED | BLOCKED_CONNECTOR (DB) |
| `/sectors/integrations` | IntegrationsSector | ACTIVE_VERIFIED | 5 حالات اتصال |
| `/sectors/ai` | AISector | ACTIVE_UNVERIFIED | يحتاج OPENAI_API_KEY |
| `/sectors/maintenance` | MaintenanceSector | ACTIVE_UNVERIFIED | BLOCKED_CONNECTOR (DB) |
| `/settings` | SystemSettingsPage | ACTIVE_VERIFIED | |
| `/settings/ai-providers` | AIProvidersPage | ACTIVE_VERIFIED | 7 حالات |
| `/settings/microsoft-oauth` | MicrosoftOAuthPage | PLACEHOLDER | يحتاج Azure App Registration |
| `/settings/payment-methods` | PaymentMethodsPage | PLACEHOLDER | |
| `/settings/print-templates` | PrintTemplatesPage | PLACEHOLDER | |
| `/settings/activity-log` | ActivityLogPage | ACTIVE_UNVERIFIED | |
| `/admin/platform` | PlatformOwner | ACTIVE_VERIFIED | لوحة المالك |
| `/admin/readiness` | ReadinessPage | ACTIVE_UNVERIFIED | |

## الصفحات الموجودة في الكود غير المربوطة في App.tsx (HIDDEN_EXISTING):
- `client/src/pages/accounting/ChartOfAccounts.tsx` → **ACTIVE_VERIFIED** (مربوطة داخل AccountingSector)
- `client/src/pages/accounting/JournalEntries.tsx` → PLACEHOLDER
- `client/src/pages/accounting/GeneralLedger.tsx` → PLACEHOLDER
- `client/src/pages/hr/*` → HIDDEN_EXISTING (مربوطة داخل HRSector)
- `client/src/pages/logistics/*` → HIDDEN_EXISTING (مربوطة داخل LogisticsSector)
- `client/src/pages/admin/Users.tsx` → HIDDEN_EXISTING
- `client/src/pages/admin/Tenants.tsx` → HIDDEN_EXISTING
- `client/src/pages/admin/AuditLog.tsx` → HIDDEN_EXISTING
- `client/src/pages/owner/evidence/EvidencePage.tsx` → HIDDEN_EXISTING
- `client/src/pages/owner/reliability/DLQPage.tsx` → HIDDEN_EXISTING
- `client/src/pages/owner/security/eBPFPage.tsx` → HIDDEN_EXISTING
- `client/src/pages/owner/system/ILMPage.tsx` → HIDDEN_EXISTING

## إجمالي:
- ACTIVE_VERIFIED: 6
- ACTIVE_UNVERIFIED: 12
- PLACEHOLDER: 3
- BLOCKED_CONNECTOR: 10 (جميعها تنتظر PostgreSQL)
- HIDDEN_EXISTING: 12
