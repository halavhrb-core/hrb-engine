# HRB Platform — TODO

## Phase 1: دمج الصفحات من HRB_MASTER_REGISTRY
- [x] نسخ 60+ صفحة React من HRB_MASTER_REGISTRY
- [x] إنشاء جدول drivers في قاعدة البيانات
- [x] إضافة drivers router إلى routers.ts
- [x] إصلاح Fleet.tsx لتوافق مع API الحالي
- [x] إصلاح TypeScript errors (0 errors)

## Phase 2: Mobile UI
- [x] إعادة تصميم HRBLayout.tsx بـ Mobile-first
- [x] Drawer Sidebar للموبايل
- [x] Bottom Navigation (5 تبويبات)
- [x] Desktop Sidebar مع Collapsible
- [x] Grouped Navigation (5 مجموعات)
- [x] تحديث App.tsx بـ routes جديدة

## Phase 3: AI Orchestrator
- [x] إنشاء aiOrchestrator router
- [x] صفحة AISettingsPage.tsx
- [x] ربط aiOrchestratorRouter بـ appRouter
- [x] اختيار النموذج المناسب حسب نوع المهمة

## Phase 4: GitHub Push + Checkpoint
- [x] GitHub Push إلى halavhrb-core/hrb-engine (main) — 103 objects pushed
- [x] حفظ Checkpoint نهائي — version: 5145d881

## المستقبل
## وثيقة القرار الهندسي الإلزامي — Enterprise Business Operating System

### المرحلة 1: إعادة هيكلة معمارية 3 طبقات ✅
- [x] إعادة تصميم Home كواجهة تعريفية/تسويقية فقط (بدون أدوات تشغيل)
- [x] إنشاء SectorHub — صفحة اختيار القطاع (12 قطاع)
- [x] إنشاء SectorLayout منفصل لكل قطاع (عزل كامل + Drawer Mobile)
- [x] تحديث App.tsx بالطبقات الثلاث

### المرحلة 2: Dashboard مركز القيادة ✅
- [x] KPIs حقيقية من قاعدة البيانات (إيرادات، شحنات، مركبات، عملاء)
- [x] Revenue Area Chart + Shipment Pie Chart
- [x] System Health bars
- [x] Sector Shortcuts (8 قطاعات)
- [x] لا يعرض أي قطاع داخله

### المرحلة 3: قطاعات العمل المعزولة ✅
- [x] LogisticsSector — Fleet, Drivers, Shipments, Trips, Customers
- [x] AccountingSector — Ledger, Journal, ZATCA, Reports
- [x] HRSector — Employees, Payroll, Leaves, Performance
- [x] RetailSector — POS, Products, Invoices
- [x] InventorySector — Items, Movements, Spare Parts
- [x] ProjectsSector — BOQ, Schedule, Claims, Quality
- [x] CRMSector — Clients, Quotations, Contracts
- [x] MonitoringSector — Cameras, Sensors
- [x] IntegrationsSector — ZATCA, n8n, Microsoft
- [x] AISector — 6 مساعدين متخصصين + Model Routing

### المستقبل
- [ ] Microsoft Azure AD authentication
- [ ] n8n webhook لأتمتة التأمين (Carrier's Liability 1M SAR)
- [ ] OTP SMS لتوقيع استلام الشحنات
- [ ] ZATCA Phase 2 full integration
- [ ] Monsha'at SME support integration
