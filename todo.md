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
- [ ] GitHub Push إلى hrb-frontend
- [ ] حفظ Checkpoint نهائي

## المستقبل
- [ ] Microsoft Auth (Azure AD) للمستخدمين المؤسسيين
- [ ] تفعيل وثيقة تأمين البضائع (Carrier's Liability)
- [ ] ربط n8n Webhook لأتمتة التأمين
- [ ] OTP للسائقين عبر SMS
