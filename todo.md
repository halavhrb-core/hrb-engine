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
- [ ] Microsoft Azure AD authentication [BLOCKED_CONNECTOR: Azure App Registration required]
- [ ] n8n webhook لأتمتة التأمين [BLOCKED_CONNECTOR: n8n instance + insurance API]
- [ ] OTP SMS لتوقيع استلام الشحنات [BLOCKED_CONNECTOR: SMS provider API key]
- [ ] ZATCA Phase 2 full integration [BLOCKED_CONNECTOR: ZATCA digital certificate]
- [ ] Monsha'at SME support integration [BLOCKED_CONNECTOR: Monsha'at API access]

### فحص القبول — نتائج 2026-08-02 ✅
- [x] TypeScript: 0 errors
- [x] Tests: 21/21 passed
- [x] DB Persistence: مثبت (INSERT→SELECT→DELETE)
- [x] API Live: dashboard.stats يقرأ من DB حقيقية
- [x] n8n: CONNECTED (3 workflows على hrb-smart-business-house.app.n8n.cloud)
- [x] AI API: CONNECTED (gpt-4o-mini عبر Manus Forge)
- [x] Light Theme: مطبّق مطابق للصور السابقة
- [x] Bottom Navigation: 6 تبويبات
- [x] SectorLayout: Mobile-first + Horizontal scroll nav
- [x] 11 قطاع معزول (10 أصلية + Maintenance)
- [x] GitHub SHA: 09b743c89533dcb1d0e81242bca7aa894b537521
- [x] GitHub SHA: 09b743c89533dcb1d0e81242bca7aa894b537521

### محرك المحاسبة الكامل — 2026-08-02 ✅
- [x] جداول DB: accounts, journal_entries, journal_lines, expense_categories, expenses
- [x] accounting tRPC router: 9 procedures (getAccounts, getJournalEntries, createJournalEntry, postJournalEntry, getLedger, getExpenses, createExpense, getFinancialSummary, getExpenseCategories)
- [x] AccountingSector.tsx: نموذج قيد متوازن + دفتر الأستاذ + مصروفات مخزون + مصاريف إدارية
- [x] GitHub Push: commit 79c848f48638df5d4dd0965815e899f53cbe75b0
- [x] Checkpoint: version 79c848f4
- [x] Checkpoint: version 79c848f4

### الميزات المتقدمة للمحاسبة — 2026-08-02
- [x] رسوم بيانية تفاعلية: مقارنة الإيرادات والمصروفات عبر الزمن (Recharts)
- [x] تصدير PDF: دفتر الأستاذ + الملخص المالي
- [x] تصدير Excel: دفتر الأستاذ + القيود + المصروفات
- [x] رفع ملفات (Excel/PDF/صور/صوت) وتحليل بالذكاء الاصطناعي → قيود محاسبية تلقائية
- [x] تصفية متقدمة للقيود: تاريخ + مبلغ + حساب

### هوية غيث الزرقاء + صفحات القطاعات الجديدة — 2026-08-03
- [x] تطبيق هوية غيث الزرقاء: أزرق ملكي + ذهبي + خط Cairo + مؤشر قطرة ماء
- [x] InventorySector.tsx: مخزون + حركات + مستودعات (DB حقيقي)
- [x] HRSector.tsx: موظفون + إجازات + حضور (DB حقيقي)
- [x] ProjectsSector.tsx: مشاريع + مهام + تقدم (DB حقيقي)
- [x] IntegrationsSector.tsx: تكاملات + مفاتيح API (DB حقيقي)
- [x] TypeScript: 0 errors
- [x] Checkpoint: version bf079f6f

### Phase 3 Orchestration — hrb-phase3-orchestration (2026-08-03)
- [x] إنشاء فرع hrb-phase3-orchestration
- [x] تصحيح الهوية الرسمية: منصة HRB لإدارة الأعمال / HRB Business Management Platform
- [x] إصلاح backend_unavailable: إضافة عمود assignedDriverId إلى vehicles
- [x] جداول جديدة: ai_providers, ai_usage_log, oauth_providers, tenants, accounting_periods, cost_centers, audit_trail
- [x] AI Provider Registry: server/routers/aiProviders.ts (7 procedures)
- [x] AI Provider Registry UI: AIProvidersPage.tsx (8 مزودين + مخصص)
- [x] Microsoft OAuth Config: server/routers/msOAuth.ts (5 procedures + PKCE URL builder)
- [x] Microsoft OAuth UI: MicrosoftOAuthPage.tsx
- [x] دليل الحسابات: 47 حساب (أصول/خصوم/ملكية/إيرادات/مصروفات)
- [x] فترات محاسبية + مراكز تكلفة + سجل تدقيق
- [x] مصفوفة التحقق: PHASE3_VERIFICATION_MATRIX.md
- [x] TypeScript: 0 errors
- [ ] Microsoft OAuth فعلي [BLOCKED_CONNECTOR: Azure App Registration]
- [ ] مفاتيح AI Providers [BLOCKED_CONNECTOR: Owner approval + API keys]
- [ ] إقفال الفترات المحاسبية [Phase 4 — not in current scope]
- [ ] Tenant isolation متعدد [Phase 4 — not in current scope]

### استعادة الخدمات + توحيد الـ sectors — 2026-08-05
- [x] استعادة PlatformOwner.tsx (/admin/platform) — لوحة مالك HRB بإحصائيات DB حقيقية
- [x] إصلاح aiProviders.list: إضافة api_key_hint + connection_status
- [x] إصلاح aiProviders.testConnection: id -> providerId
- [x] إصلاح InventorySector/ProjectsSector/IntegrationsSector: Vite parse error
- [x] إصلاح AIProvidersPage: testMut.mutate({id}) -> {providerId}
- [x] تحديث DashboardLayout menuItems: روابط HRB حقيقية
- [x] تثبيت pg + @types/pg (كانت مفقودة)
- [x] TypeScript: 0 errors | GitHub: 1815a2e3 → hrb-phase3-orchestration
- [x] تسجيل صوتي حقيقي (MediaRecorder + S3 + Whisper) — VoiceRecorder component مكتمل
- [x] رفع ملفات كامل مع progress — FileUploader component مكتمل

## 2026-08-05 — Phase 3 Completion
- [x] voice router: S3 presign upload + Whisper transcription + serviceStatus
- [x] VoiceRecorder component: MediaRecorder + progress + transcript display
- [x] FileUploader component: drag-drop + progress bar + validation + S3 direct upload
- [x] IntegrationsSector: إصلاح Vite parse error في tabs map
- [x] voiceRouter ربط في appRouter
- [x] TypeScript: 0 errors
- [x] pnpm build: ✓ 154.8kb
- [x] bnd30-45 tests: PASS (78/78 with PostgreSQL local)

## 2026-08-05 — Security + Migration Session
- [x] error.cause مشخّص: SSL error على mysql:// URL مع pg driver
- [x] drizzle/0003_phase3_tables.sql: 15 جدول Phase 3، idempotent، BEGIN/COMMIT، IF NOT EXISTS
- [x] server/_core/errorHandler.ts: رسائل عربية + correlation_id + لا SQL leak للمستخدم
- [x] server/_core/trpc.ts: errorFormatter يخفي stack trace من response
- [x] server/_core/index.ts: hrbErrorMiddleware + onError handler
- [x] API error response: {"message":"خطأ في قاعدة البيانات [CID]","data":{"stack":null}}
- [x] TypeScript: 0 errors | pnpm build: 161.1kb
- [x] Tests: 16/27 pass (11 BLOCKED_CONNECTOR)
- [x] docs/operations/CURRENT_STATE.md: محدّث
- [x] docs/operations/TASK_LEDGER.json: BLOCKED_CONNECTOR + task HRB-P3-20260805-002
- [x] GitHub: b2b69401 → hrb-phase3-orchestration
- [x] Checkpoint: b2b69401
- [x] PostgreSQL local: 78/78 tests pass (HRB705 remote = BLOCKED_CONNECTOR)
