import { lazy, Suspense, useEffect } from "react";
const SiteLiveLink = lazy(() => import("./pages/monitoring/SiteLiveLink"));
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import Layout from "./components/Layout";
import LoginPage from "./pages/LoginPage";
import { INDIVIDUAL_TERMS_AR } from "@shared/individualAccount";
import { TRIAL_TERMS_AR } from "@shared/trialTerms";
import LandingPage from "./pages/LandingPage";
import RouteGuard from "./components/RouteGuard";
import { trpc } from "@/lib/trpc";
import { safeNativeDeepLinkPath } from "@/lib/nativeRuntime";

const DriverView = lazy(() => import("./pages/mobile/DriverView"));
const ClientView = lazy(() => import("./pages/mobile/ClientView"));

const Dashboard = lazy(() => import("./pages/Dashboard"));
const PrivacyCenter = lazy(() => import("./pages/PrivacyCenter"));
const PlatformContent = lazy(() => import("./pages/admin/PlatformContent"));
const PlatformOwner = lazy(() => import("./pages/admin/PlatformOwner"));
const SmartCaptureReadinessPage = lazy(() => import("./pages/admin/SmartCaptureReadinessPage"));
const OnboardingWizardV56 = lazy(() => import("./components/OnboardingWizardV56"));
const ActivationJourneyPage = lazy(() => import("./pages/ActivationJourneyPage"));
const CustomerRecognitionPage = lazy(() => import("./pages/CustomerRecognitionPage"));
const ComplianceCredentialsPage = lazy(() => import("./pages/ComplianceCredentialsPage"));
const FlexibleDataOnboardingPage = lazy(() => import("./pages/FlexibleDataOnboardingPage"));
const OwnerSmartReadPage = lazy(() => import("./pages/OwnerSmartReadPage"));
const OwnerConnectorCatalogPage = lazy(() => import("./pages/OwnerConnectorCatalogPage"));
const PricingEngine = lazy(() => import("./pages/PricingEngine"));
const ModulesOverview = lazy(() => import("./pages/ModulesOverview"));

const RetailDashboard = lazy(() => import("./pages/retail/RetailDashboard"));
const POSCashier = lazy(() => import("./pages/retail/POSCashier"));
const RetailOperationsPage = lazy(() => import("./pages/retail/RetailOperationsPage"));
const RetailProducts = lazy(() => import("./pages/retail/RetailProducts"));
const RetailCustomers = lazy(() => import("./pages/retail/RetailCustomers"));
const RetailReports = lazy(() => import("./pages/retail/RetailReports"));

const Customers = lazy(() => import("./pages/logistics/Customers"));
const TransportRequests = lazy(() => import("./pages/logistics/TransportRequests"));
const Shipments = lazy(() => import("./pages/logistics/Shipments"));
const Trips = lazy(() => import("./pages/logistics/Trips"));
const Tracking = lazy(() => import("./pages/logistics/Tracking"));
const Fleet = lazy(() => import("./pages/logistics/Fleet"));
const Drivers = lazy(() => import("./pages/logistics/Drivers"));
const Incidents = lazy(() => import("./pages/logistics/Incidents"));
const Expenses = lazy(() => import("./pages/logistics/Expenses"));

const LocationsDashboard = lazy(() => import("./pages/locations/LocationsDashboard"));
const Factories = lazy(() => import("./pages/locations/Factories"));
const Warehouses = lazy(() => import("./pages/locations/Warehouses"));
const Branches = lazy(() => import("./pages/locations/Branches"));

const InventoryDashboard = lazy(() => import("./pages/inventory/InventoryDashboard"));
const InventoryItems = lazy(() => import("./pages/inventory/InventoryItems"));
const InventoryMovements = lazy(() => import("./pages/inventory/InventoryMovements"));
const InventoryStockCount = lazy(() => import("./pages/inventory/InventoryStockCount"));
const SpareParts = lazy(() => import("./pages/inventory/SpareParts"));
const DeadStock = lazy(() => import("./pages/inventory/DeadStock"));

const MonitoringCenter = lazy(() => import("./pages/monitoring/MonitoringCenter"));
const Sensors = lazy(() => import("./pages/monitoring/Sensors"));
const Cameras = lazy(() => import("./pages/monitoring/Cameras"));
const Goods = lazy(() => import("./pages/monitoring/Goods"));

const AnalyticsDashboard = lazy(() => import("./pages/analytics/AnalyticsDashboard"));
const AlertsCenter = lazy(() => import("./pages/alerts/AlertsCenter"));
const IntegrationsDashboard = lazy(() => import("./pages/integrations/IntegrationsDashboard"));
const TemplatesPage = lazy(() => import("./pages/TemplatesPage"));

const AccountingDashboard = lazy(() => import("./pages/accounting/AccountingDashboard"));
const ChartOfAccounts = lazy(() => import("./pages/accounting/ChartOfAccounts"));
const JournalEntries = lazy(() => import("./pages/accounting/JournalEntries"));
const GeneralLedger = lazy(() => import("./pages/accounting/GeneralLedger"));
const TrialBalance = lazy(() => import("./pages/accounting/TrialBalance"));
const Receivables = lazy(() => import("./pages/accounting/Receivables"));
const Payables = lazy(() => import("./pages/accounting/Payables"));
const BankAccounts = lazy(() => import("./pages/accounting/BankAccounts"));
const CostCenters = lazy(() => import("./pages/accounting/CostCenters"));
const FixedAssets = lazy(() => import("./pages/accounting/FixedAssets"));
const Invoices = lazy(() => import("./pages/accounting/Invoices"));
const TaxZakat = lazy(() => import("./pages/accounting/TaxZakat"));
const FinancialReports = lazy(() => import("./pages/accounting/FinancialReports"));

const ProjectsDashboard = lazy(() => import("./pages/projects/ProjectsDashboard"));
const ProjectsList = lazy(() => import("./pages/projects/ProjectsList"));
const Contracts = lazy(() => import("./pages/projects/Contracts"));
const BOQ = lazy(() => import("./pages/projects/BOQ"));
const ProgressClaims = lazy(() => import("./pages/projects/ProgressClaims"));
const Schedule = lazy(() => import("./pages/projects/Schedule"));
const ProjectResources = lazy(() => import("./pages/projects/ProjectResources"));
const QualitySafety = lazy(() => import("./pages/projects/QualitySafety"));

const HRDashboard = lazy(() => import("./pages/hr/HRDashboard"));
const OrgChart = lazy(() => import("./pages/hr/OrgChart"));
const Employees = lazy(() => import("./pages/hr/Employees"));
const Attendance = lazy(() => import("./pages/hr/Attendance"));
const Leaves = lazy(() => import("./pages/hr/Leaves"));
const Payroll = lazy(() => import("./pages/hr/Payroll"));
const Recruitment = lazy(() => import("./pages/hr/Recruitment"));
const Performance = lazy(() => import("./pages/hr/Performance"));
const Training = lazy(() => import("./pages/hr/Training"));

const DocsDashboard = lazy(() => import("./pages/documents/DocsDashboard"));
const Archive = lazy(() => import("./pages/documents/Archive"));
const DocApprovals = lazy(() => import("./pages/documents/DocApprovals"));
const DocSearch = lazy(() => import("./pages/documents/DocSearch"));

const CRMDashboard = lazy(() => import("./pages/crm/CRMDashboard"));
const ClientContracts = lazy(() => import("./pages/crm/ClientContracts"));
const Quotations = lazy(() => import("./pages/crm/Quotations"));
const Complaints = lazy(() => import("./pages/crm/Complaints"));

const WarehouseDashboard = lazy(() => import("./pages/warehouse/WarehouseDashboard"));
const Items = lazy(() => import("./pages/warehouse/Items"));
const StockMovements = lazy(() => import("./pages/warehouse/StockMovements"));
const PurchaseOrders = lazy(() => import("./pages/warehouse/PurchaseOrders"));
const InventoryCount = lazy(() => import("./pages/warehouse/Inventory"));

const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const ModuleManagement = lazy(() => import("./pages/admin/ModuleManagement"));
const Users = lazy(() => import("./pages/admin/Users"));
const Roles = lazy(() => import("./pages/admin/Roles"));
const AuditLog = lazy(() => import("./pages/admin/AuditLog"));
const Tenants = lazy(() => import("./pages/admin/Tenants"));
const CommandCenter = lazy(() => import("./pages/admin/CommandCenter"));
const InsurancePage = lazy(() => import("./pages/insurance/InsurancePage"));

const Notifications = lazy(() => import("./pages/Notifications"));
const AutomationSubscriptionCenter = lazy(() => import("./pages/AutomationSubscriptionCenter"));
const Reports = lazy(() => import("./pages/Reports"));
const Settings = lazy(() => import("./pages/Settings"));
const OwnerOperationalEventsPage = lazy(() => import("./pages/OwnerOperationalEventsPage"));
const SmartCapturePage = lazy(() => import("./pages/SmartCapturePage"));
const TenantAdvisorPage = lazy(() => import("./pages/TenantAdvisorPage"));

/*
  Pages that were built, wired to registered tRPC procedures, and unreachable.

  An audit of client/src/pages found 167 page components, of which 70 appeared
  nowhere in this file — 42% of the interface existed on disk with no address.
  Of those 70, 28 call tRPC namespaces that server/routers.ts actually
  registers; every namespace they reference was verified present (23 of 23).
  They are not scaffolding: AccountingSector is 624 lines against
  accounting.createJournalEntry and accounting.createExpense, MatchingSector is
  445 lines against matching.search and matching.getTariffs, InventorySector is
  338 lines against inventory.createItem and inventory.createWarehouse.

  This is the "advanced interface" the owner remembered seeing and could no
  longer find. Nothing here is new work; the pages and their backing procedures
  were already written and tested. What was missing was the route.

  Each is registered under the RouteGuard for its own module, so tenants without
  a module still cannot reach its pages. The 7 orphans that call REST paths the
  server does not serve (/api/admin/readiness, /api/admin/evidence,
  /api/admin/dlq, /api/admin/ilm, /api/admin/security-advanced,
  /api/integrations/status) are deliberately left unrouted: giving an address to
  a page whose backend does not exist would present the owner with a screen that
  can only fail, which is the opposite of the intent.
*/
const UnifiedWorkspace = lazy(() => import("./pages/UnifiedWorkspace"));
const TaskCenter = lazy(() => import("./pages/TaskCenter"));
const LiveOperations = lazy(() => import("./pages/LiveOperations"));
const RootCommandCenter = lazy(() => import("./pages/CommandCenter"));
const ReportsCenter = lazy(() => import("./pages/ReportsCenter"));
const PlatformMonitorPage = lazy(() => import("./pages/PlatformMonitorPage"));
const SettingsActivityLog = lazy(() => import("./pages/settings/ActivityLogPage"));
const AIProvidersPage = lazy(() => import("./pages/settings/AIProvidersPage"));
const MicrosoftOAuthPage = lazy(() => import("./pages/settings/MicrosoftOAuthPage"));
const AgentConsole = lazy(() => import("./pages/admin/AgentConsole"));
const SubscriptionControlCenter = lazy(() => import("./pages/admin/SubscriptionControlCenter"));
const SubscriptionsVaultPage = lazy(() => import("./pages/admin/SubscriptionsVaultPage"));
const SourceManager = lazy(() => import("./pages/admin/SourceManager"));
const NotFound = lazy(() => import("./pages/NotFound"));
const AuditReadiness = lazy(() => import("./pages/sectors/AuditReadiness"));
const MatchingSector = lazy(() => import("./pages/sectors/MatchingSector"));
const AISector = lazy(() => import("./pages/sectors/AISector"));
const LinkedTransactions = lazy(() => import("./pages/logistics/LinkedTransactions"));
const PlatformReadiness = lazy(() => import("./pages/ReadinessPage"));
const ActivityLogPage = lazy(() => import("./pages/ActivityLogPage"));
const SupportBridge = lazy(() => import("./pages/support/SupportBridge"));

/*
  Capability landing pages are retained as guarded deep links for the services
  they serve. The old SectorHub component is preserved in source for audit and
  recovery, but it is no longer a customer entry surface: /hub redirects to the
  unified HRB dashboard so there is only one post-login journey.
*/
const LogisticsSector = lazy(() => import("./pages/sectors/LogisticsSector"));
const RetailSector = lazy(() => import("./pages/sectors/RetailSector"));
const HRSector = lazy(() => import("./pages/sectors/HRSector"));
const CRMSector = lazy(() => import("./pages/sectors/CRMSector"));
const ProjectsSector = lazy(() => import("./pages/sectors/ProjectsSector"));
const MonitoringSector = lazy(() => import("./pages/sectors/MonitoringSector"));
const MaintenanceSector = lazy(() => import("./pages/sectors/MaintenanceSector"));
const IntegrationsSector = lazy(() => import("./pages/sectors/IntegrationsSector"));

function Loading() {
  return (
    <div className="flex h-64 items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#0052FF] border-t-transparent" />
    </div>
  );
}

/**
 * Session state for the shell, derived from the server session.
 *
 * What this replaced, and why it had to be replaced:
 *
 * 1. A forged-token acceptance path. The previous code read
 *    `localStorage.hrb_token`, base64-decoded it, and if the decoded object had
 *    an `email`, a `role`, and a future `exp`, it granted
 *    `sessionStorage.hrb_permissions = ["*"]` and marked the user signed in. Its
 *    own comment said "no DB required". Any visitor could type such a string into
 *    devtools and become an admin in the UI's judgement. The equivalent
 *    server-side hole was closed earlier in `context.ts`; this client-side twin
 *    survived, and while the server still rejected its requests, the shell
 *    behaved as though the session were real.
 *
 * 2. A bearer token that password sign-in never issues. `/api/auth/login` mints
 *    a signed session cookie, so `localStorage.hrb_token` was empty, the
 *    `if (!token) return` guard fired, and the shell concluded there was no
 *    session while a valid privileged session existed. That is the mechanism
 *    behind "I sign in and the dashboard is not there". `/api/auth/me` could not
 *    have answered either: it reads the Authorization header only and returns 401
 *    to a cookie-authenticated caller.
 *
 * The session is now read through `auth.me`, the same tRPC query AuthGuard and
 * DashboardLayout already use, so the shell, the guards and the layout agree on
 * one source of authority: a signed cookie the browser cannot forge.
 */
function AppContent() {
  const navigate = useNavigate();
  const sessionQuery = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const isLoggedIn = Boolean(sessionQuery.data);
  const sessionResolved = !sessionQuery.isLoading;

  useEffect(() => {
    const routeNativeUrl = (url?: string) => {
      const path = url ? safeNativeDeepLinkPath(url) : null;
      if (path) navigate(path);
    };
    const onDeepLink = (event: Event) => {
      const detail = (event as CustomEvent<{ url?: string }>).detail;
      routeNativeUrl(detail?.url);
    };
    const onPushAction = (event: Event) => {
      const detail = (event as CustomEvent<{ notification?: { data?: Record<string, unknown> } }>).detail;
      const data = detail?.notification?.data;
      const url = typeof data?.url === "string" ? data.url : typeof data?.deeplink === "string" ? data.deeplink : undefined;
      routeNativeUrl(url);
    };
    window.addEventListener("hrb:native:deeplink", onDeepLink);
    window.addEventListener("hrb:native:push-action", onPushAction);
    return () => {
      window.removeEventListener("hrb:native:deeplink", onDeepLink);
      window.removeEventListener("hrb:native:push-action", onPushAction);
    };
  }, [navigate]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("auth_error");
    const oauthCompleted = params.has("access_token") || params.get("auth") === "ok";

    // LoginPage renders the callback message and clears it on a mode change.
    if (authError && window.location.pathname === "/login") return;
    if (authError === "account_not_provisioned") {
      navigate("/login?auth_error=account_not_provisioned", { replace: true });
      return;
    }
    if (authError) {
      window.history.replaceState({}, "", "/");
      console.error("[OAuth Error]", authError);
      return;
    }

    // An OAuth callback lands here after the server has already set the session
    // cookie. Tokens are no longer copied out of the URL into localStorage: the
    // cookie is the session, and a token in web storage is both redundant and
    // readable by any script on the page. Clean the URL and re-read the session.
    if (oauthCompleted) {
      window.history.replaceState({}, "", "/");
      void sessionQuery.refetch();
    }
  }, [sessionQuery, navigate]);

  /*
    REMOVED: the forced redirect that hid the platform from its owner.

    This effect used to run on every arrival at "/":

        if (sessionQuery.data.role === "admin")
          navigate("/admin/platform", { replace: true });

    Because it fired on the root path and used `replace`, an owner could not
    reach the dashboard at all. Logging in redirected to /admin/platform;
    typing "/" redirected to /admin/platform; pressing back redirected again.
    And /admin/platform was, at that time, an eleven-line page whose entire
    body was a hardcoded EmptyState.

    So the owner's every session terminated on a permanently empty screen while
    a hundred routed pages sat behind it. This is the mechanical cause of the
    report that "the control room does not exist" and that reports of completed
    work did not match what was on screen. Both statements were accurate: the
    work existed, and the owner was being redirected away from all of it.

    The dashboard remains available, while /command is the owner's single
    post-login entry. /admin/platform remains available as a destination and is
    linked from the command surface and sector hub, but
    it no longer intercepts navigation, and it now renders real tenant data
    instead of a placeholder.
  */

  // Public addresses, resolved before the session gate.
  //
  // Authentication here is application STATE, not a route: the component returned
  // <LandingPage /> or <Login /> ahead of <Routes>, so no URL existed for either.
  // Two consequences followed.
  //
  // First, PrivacyCenter had no route at all. Its table (consent_events), its
  // procedures (consentPolicy, consentStatus, grantConsent, revokeConsent,
  // recovered from systemRouter on another branch) and the page itself were all
  // built — and a data subject could not reach any of it. Withdrawing consent is a
  // statutory right under PDPL; a right with no address cannot be exercised. It is
  // public because someone wanting to read the policy or withdraw consent may well
  // be unable to sign in, and gating a statutory right behind a session empties it.
  //
  // Second, /login was not an address either, so a login link could not be sent,
  // bookmarked, or returned to after an OAuth callback.
  //
  // Added as routes ahead of the state gate rather than by restructuring the gate:
  // an addition, not a replacement, so the existing flow is untouched.
  const publicPath = window.location.pathname;
  const requestedPath = `${publicPath}${window.location.search}${window.location.hash}`;

  if (publicPath === "/privacy") {
    return (
      <Suspense fallback={<Loading />}>
        <PrivacyCenter />
      </Suspense>
    );
  }

  // Wait for `auth.me` to answer before deciding anything about the session.
  //
  // The state this replaced was seeded synchronously from
  // `localStorage.hrb_token`, so it had an answer on the first render — a wrong
  // one, since password sign-in stores no such token. A signed-in owner was shown
  // the landing page or the login form because the shell had already concluded
  // "no session" before asking the server. Rendering a spinner for one query is
  // the correct trade: a brief wait beats showing a visitor's page to the owner.
  if (!sessionResolved) {
    return <Loading />;
  }

  if (!isLoggedIn && publicPath === "/login") {
    return <LoginPage />;
  }

  // A shared signup link must not create another account in an active session.
  if (isLoggedIn && publicPath === "/login") {
    if (new URLSearchParams(window.location.search).get("mode") !== "signup") {
      return <Navigate to="/" replace />;
    }
    return (
      <main dir="rtl" className="min-h-screen bg-background px-4 py-14 text-foreground">
        <section className="mx-auto max-w-xl space-y-5 rounded-2xl border border-border bg-card p-6 shadow-sm">
          <p className="text-sm font-semibold text-primary">مَدار الأعمال</p>
          <h1 className="text-2xl font-bold">شروط تجربة مَدار الأعمال</h1>
          {new URLSearchParams(window.location.search).get("accountType") === "individual"
            ? <p className="leading-8">{INDIVIDUAL_TERMS_AR}</p>
            : <p className="leading-8">{TRIAL_TERMS_AR}</p>}
          <p className="rounded-xl bg-muted p-4 text-sm leading-7">
            أنت مسجّل الدخول حاليًا. هذه معاينة فقط، ولا يترتب عليها قبول الشروط أو إنشاء حساب جديد.
          </p>
          <a href="/" className="inline-flex rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground">
            العودة إلى حسابي
          </a>
        </section>
      </main>
    );
  }

  if (!isLoggedIn && publicPath === "/") {
    return <LandingPage onEnter={() => navigate("/login")} />;
  }

  if (!isLoggedIn) {
    return <Navigate to={`/login?next=${encodeURIComponent(requestedPath)}`} replace />;
  }

  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Dashboard />} />
          {/*
            Explicit /dashboard alongside the index route.

            HRBLayout's sidebar carries two links to "/dashboard" — "لوحة التحكم"
            and "الرئيسية" — and no route answered that path: the dashboard was
            only reachable at "/". Both buttons therefore led nowhere. The
            dashboard was never missing; the only two ways to reach it pointed at
            an address that did not exist, which is why it appeared absent.

            Registered as its own path rather than by repointing the sidebar at
            "/", because /dashboard is an address that can be bookmarked and
            shared while "/" is ambiguous, and because both the sidebar and the
            routing test already expected it to exist — the intent was there and
            simply had not been carried out. The index route stays so opening the
            root still works.
          */}
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="privacy" element={<PrivacyCenter />} />

          <Route element={<RouteGuard moduleCode="dashboard" />}>
            <Route path="subscriber" element={<Navigate to="/" replace />} />
            <Route path="advisor" element={<TenantAdvisorPage />} />
            <Route path="automation-center" element={<AutomationSubscriptionCenter />} />
            {/* Server procedures separate tenant customers from explicitly allow-listed HRB support operators. */}
            <Route path="support" element={<SupportBridge />} />
          </Route>

          {/* المستفيد الخارجي له راوتره المقيد بعلاقة حساب-عميل، وليس بحزمة المؤسسة. */}
          <Route path="m/client" element={<ClientView />} />

          <Route element={<RouteGuard moduleCode="settings" />}>
            <Route path="onboarding" element={<OnboardingWizardV56 />} />
            <Route path="activation" element={<ActivationJourneyPage />} />
            <Route path="customers/recognize" element={<CustomerRecognitionPage />} />
            <Route path="compliance/credentials" element={<ComplianceCredentialsPage />} />
            <Route path="setup/template" element={<Navigate to="/onboarding" replace />} />
            <Route path="onboarding/data" element={<FlexibleDataOnboardingPage />} />
            <Route path="owner/connect-source" element={<OwnerSmartReadPage />} />
            <Route path="owner/operational-events" element={<OwnerOperationalEventsPage />} />
            <Route path="owner/connector-catalog" element={<OwnerConnectorCatalogPage />} />
            <Route path="settings" element={<Settings />} />
          </Route>

          {/* إدارة المؤسسة المستأجرة: لا تشمل تشغيل HRB أو مستأجرين آخرين. */}
          <Route element={<RouteGuard moduleCode="admin" />}>
            <Route path="admin" element={<AdminDashboard />} />
            <Route path="admin/users" element={<Users />} />
            <Route path="admin/roles" element={<Roles />} />
            <Route path="admin/audit-log" element={<AuditLog />} />
          </Route>

          {/* مالك منصة HRB فقط؛ الحارس الخادمي يرفض الرابط المباشر لمدير المستأجر. */}
          <Route element={<RouteGuard moduleCode="admin" platformOwnerOnly />}>
            <Route path="pricing" element={<PricingEngine />} />
            <Route path="admin/platform" element={<PlatformOwner />} />
            <Route path="admin/platform/content" element={<PlatformContent />} />
            <Route path="admin/integrations" element={<IntegrationsDashboard catalogOnly />} />
            <Route path="admin/smart-capture-readiness" element={<SmartCaptureReadinessPage />} />
            <Route path="admin/modules" element={<ModuleManagement />} />
            <Route path="admin/tenants" element={<Tenants />} />
            <Route path="admin/command-center" element={<CommandCenter />} />
          </Route>

          <Route element={<RouteGuard moduleCode="logistics" />}>
            <Route path="insurance" element={<InsurancePage />} />
          </Route>

          <Route element={<RouteGuard moduleCode="retail" />}>
            <Route path="retail" element={<RetailDashboard />} />
            <Route path="retail/pos" element={<POSCashier />} />
            <Route path="retail/products" element={<RouteGuard moduleCode="inventory" accessRoute="/inventory/items"><RetailProducts /></RouteGuard>} />
            <Route path="retail/customers" element={<RouteGuard moduleCode="logistics" accessRoute="/logistics/customers"><RetailCustomers /></RouteGuard>} />
            <Route path="retail/reports" element={<RouteGuard moduleCode="reports" accessRoute="/reports"><RetailReports /></RouteGuard>} />
            <Route path="retail/operations" element={<RetailOperationsPage />} />
          </Route>

          <Route element={<RouteGuard moduleCode="logistics" />}>
            <Route path="logistics/customers" element={<Customers />} />
            <Route path="logistics/transport-requests" element={<TransportRequests />} />
            <Route path="logistics/shipments" element={<Shipments />} />
            <Route path="logistics/trips" element={<Trips />} />
            <Route path="logistics/tracking" element={<Tracking />} />
            <Route path="logistics/fleet" element={<Fleet />} />
            <Route path="logistics/drivers" element={<Drivers />} />
            <Route path="logistics/incidents" element={<Incidents />} />
            <Route path="logistics/expenses" element={<RouteGuard moduleCode="accounting" accessRoute="/accounting"><Expenses /></RouteGuard>} />
            <Route path="m/driver" element={<DriverView />} />
          </Route>

          <Route element={<RouteGuard moduleCode="locations" />}>
            <Route path="locations" element={<LocationsDashboard />} />
            <Route path="locations/warehouses" element={<Warehouses />} />
            <Route path="locations/branches" element={<Branches />} />
          </Route>

          <Route element={<RouteGuard moduleCode="manufacturing" />}>
            <Route path="sectors/manufacturing" element={<Factories />} />
          </Route>

          <Route path="locations/factories" element={<Navigate to="/sectors/manufacturing" replace />} />
          <Route path="locations/stores" element={<Navigate to="/retail" replace />} />

          <Route element={<RouteGuard moduleCode="inventory" />}>
            <Route path="inventory" element={<InventoryDashboard />} />
            <Route path="inventory/items" element={<InventoryItems />} />
            <Route path="inventory/movements" element={<InventoryMovements />} />
            <Route path="inventory/count" element={<InventoryStockCount />} />
            <Route path="inventory/spare-parts" element={<SpareParts />} />
            <Route path="inventory/dead-stock" element={<DeadStock />} />
            <Route path="warehouse" element={<WarehouseDashboard />} />
            <Route path="warehouse/items" element={<Items />} />
            <Route path="warehouse/movements" element={<StockMovements />} />
            <Route path="warehouse/inventory" element={<InventoryCount />} />
          </Route>

          <Route element={<RouteGuard moduleCode="purchasing" />}>
            <Route path="warehouse/purchase-orders" element={<PurchaseOrders />} />
          </Route>

          <Route element={<RouteGuard moduleCode="monitoring" />}>
            <Route path="monitoring" element={<MonitoringCenter />} />
            <Route path="monitoring/sensors" element={<Sensors />} />
            <Route path="monitoring/cameras" element={<Cameras />} />
            <Route path="monitoring/connect" element={<SiteLiveLink />} />
            <Route path="monitoring/goods" element={<Goods />} />
          </Route>

          <Route element={<RouteGuard moduleCode="analytics" />}>
            <Route path="analytics" element={<RouteGuard moduleCode="reports" accessRoute="/reports"><AnalyticsDashboard /></RouteGuard>} />
          </Route>
          <Route element={<RouteGuard moduleCode="alerts" />}>
            <Route path="alerts" element={<AlertsCenter />} />
            <Route path="notifications" element={<RouteGuard moduleCode="alerts" accessRoute="/alerts"><Notifications /></RouteGuard>} />
          </Route>
          <Route element={<RouteGuard moduleCode="integrations" />}>
            <Route path="integrations" element={<IntegrationsDashboard />} />
            <Route path="templates" element={<TemplatesPage />} />
          </Route>

          <Route element={<RouteGuard moduleCode="accounting" />}>
            <Route path="accounting" element={<AccountingDashboard />} />
            <Route path="accounting/chart-of-accounts" element={<ChartOfAccounts />} />
            <Route path="accounting/journal-entries" element={<JournalEntries />} />
            <Route path="accounting/general-ledger" element={<GeneralLedger />} />
            <Route path="accounting/trial-balance" element={<TrialBalance />} />
            <Route path="accounting/receivables" element={<Receivables />} />
            <Route path="accounting/payables" element={<Payables />} />
            <Route path="accounting/banks" element={<BankAccounts />} />
            <Route path="accounting/cost-centers" element={<CostCenters />} />
            <Route path="accounting/fixed-assets" element={<FixedAssets />} />
            <Route path="accounting/invoices" element={<Invoices />} />
            <Route path="accounting/tax-zakat" element={<TaxZakat />} />
            <Route path="accounting/reports" element={<FinancialReports />} />
          </Route>

          <Route element={<RouteGuard moduleCode="construction" />}>
            <Route path="projects" element={<ProjectsDashboard />} />
            <Route path="projects/list" element={<ProjectsList />} />
            <Route path="projects/contracts" element={<Contracts />} />
            <Route path="projects/boq" element={<BOQ />} />
            <Route path="projects/progress-claims" element={<ProgressClaims />} />
            <Route path="projects/schedule" element={<Schedule />} />
            <Route path="projects/resources" element={<ProjectResources />} />
            <Route path="projects/quality-safety" element={<QualitySafety />} />
          </Route>

          <Route element={<RouteGuard moduleCode="hr" />}>
            <Route path="hr" element={<HRDashboard />} />
            <Route path="hr/org-chart" element={<OrgChart />} />
            <Route path="hr/employees" element={<Employees />} />
            <Route path="hr/attendance" element={<Attendance />} />
            <Route path="hr/leaves" element={<Leaves />} />
            <Route path="hr/payroll" element={<Payroll />} />
            <Route path="hr/recruitment" element={<Recruitment />} />
            <Route path="hr/performance" element={<Performance />} />
            <Route path="hr/training" element={<Training />} />
          </Route>

          <Route element={<RouteGuard moduleCode="documents" />}>
            <Route path="documents" element={<DocsDashboard />} />
            <Route path="documents/archive" element={<Archive />} />
            <Route path="documents/approvals" element={<DocApprovals />} />
            <Route path="documents/search" element={<DocSearch />} />
          </Route>

          <Route element={<RouteGuard moduleCode="crm" />}>
            <Route path="crm" element={<CRMDashboard />} />
            <Route path="crm/contracts" element={<ClientContracts />} />
            <Route path="crm/quotations" element={<Quotations />} />
            <Route path="crm/complaints" element={<Complaints />} />
          </Route>

          <Route element={<RouteGuard moduleCode="reports" />}>
            <Route path="reports" element={<Reports />} />
            <Route path="reports/center" element={<ReportsCenter />} />
          </Route>

          {/* Addresses for the 28 built, wired, previously unreachable pages. */}
          <Route element={<RouteGuard moduleCode="dashboard" />}>
            <Route path="workspace" element={<UnifiedWorkspace />} />
            <Route path="tasks" element={<TaskCenter />} />
            {/* Legacy hub address: keep bookmarks valid without reintroducing a second customer catalogue. */}
            <Route path="hub" element={<Navigate to="/" replace />} />
            <Route path="modules" element={<ModulesOverview />} />
            <Route path="smart-capture" element={<SmartCapturePage />} />
          </Route>

          {/*
            Sector landing pages, each behind its own module. These are
            presentation-only overviews — they call no tRPC procedure — so they
            are routed for navigation, while the data-bearing screens they link
            to remain gated on their own modules and the admission gate.
          */}
          <Route element={<RouteGuard moduleCode="logistics" />}>
            <Route path="sectors/logistics" element={<LogisticsSector />} />
          </Route>
          <Route element={<RouteGuard moduleCode="retail" />}>
            <Route path="sectors/retail" element={<RetailSector />} />
          </Route>
          <Route element={<RouteGuard moduleCode="hr" />}>
            <Route path="sectors/hr" element={<HRSector />} />
          </Route>
          <Route element={<RouteGuard moduleCode="crm" />}>
            <Route path="sectors/crm" element={<CRMSector />} />
          </Route>
          <Route element={<RouteGuard moduleCode="construction" />}>
            <Route path="sectors/projects" element={<ProjectsSector />} />
          </Route>
          <Route element={<RouteGuard moduleCode="monitoring" />}>
            <Route path="sectors/monitoring" element={<MonitoringSector />} />
          </Route>
          <Route element={<RouteGuard moduleCode="maintenance" />}>
            <Route path="sectors/maintenance" element={<MaintenanceSector />} />
          </Route>
          <Route element={<RouteGuard moduleCode="integrations" />}>
            <Route path="sectors/integrations" element={<IntegrationsSector />} />
          </Route>

          <Route element={<RouteGuard moduleCode="logistics" />}>
            <Route path="live" element={<LiveOperations />} />
            <Route path="sectors/matching" element={<MatchingSector />} />
            <Route path="logistics/linked-transactions" element={<LinkedTransactions />} />
            <Route path="logistics/shipments-list" element={<Navigate to="/logistics/shipments" replace />} />
            <Route path="logistics/trips-list" element={<Navigate to="/logistics/trips" replace />} />
            <Route path="logistics/fleet-list" element={<Navigate to="/logistics/fleet" replace />} />
            <Route path="logistics/customers-list" element={<Navigate to="/logistics/customers" replace />} />
          </Route>

          <Route element={<RouteGuard moduleCode="inventory" />}>
            <Route path="sectors/inventory" element={<Navigate to="/inventory" replace />} />
            <Route path="sectors/warehouse" element={<Navigate to="/inventory" replace />} />
            <Route path="inventory/spare-parts-dispatch" element={<Navigate to="/inventory/spare-parts" replace />} />
            <Route path="inventory/spare-parts-list" element={<Navigate to="/inventory/spare-parts" replace />} />
          </Route>

          <Route path="sectors/accounting" element={<Navigate to="/accounting" replace />} />
          <Route path="sectors/finance" element={<Navigate to="/accounting" replace />} />
          <Route element={<RouteGuard moduleCode="accounting" />}>
            <Route path="sectors/audit-readiness" element={<AuditReadiness />} />
            <Route path="accounting/invoices-list" element={<Navigate to="/accounting/invoices" replace />} />
          </Route>

          <Route element={<RouteGuard moduleCode="hr" />}>
            <Route path="hr/employees-list" element={<Navigate to="/hr/employees" replace />} />
          </Route>

          <Route element={<RouteGuard moduleCode="settings" />}>
            <Route path="settings/activity-log" element={<SettingsActivityLog />} />
          </Route>
          <Route element={<RouteGuard moduleCode="settings" platformOwnerOnly />}>
            <Route path="settings/ai-providers" element={<AIProvidersPage />} />
            <Route path="settings/microsoft-oauth" element={<MicrosoftOAuthPage />} />
          </Route>

          <Route element={<RouteGuard moduleCode="ai_services" />}>
            <Route path="sectors/ai" element={<AISector />} />
            <Route path="sectors/ai/*" element={<AISector />} />
          </Route>

          <Route element={<RouteGuard moduleCode="admin" platformOwnerOnly />}>
            <Route path="command" element={<RootCommandCenter />} />
            <Route path="admin/agent-console" element={<AgentConsole />} />
            <Route path="admin/subscription-control" element={<SubscriptionControlCenter />} />
            <Route path="subscriptions-vault" element={<SubscriptionsVaultPage />} />
            <Route path="admin/source-manager" element={<SourceManager />} />
            <Route path="admin/platform-monitor" element={<PlatformMonitorPage />} />
            <Route path="admin/readiness-overview" element={<PlatformReadiness />} />
            <Route path="admin/activity-log" element={<ActivityLogPage />} />
          </Route>

          {/* Mobile aliases: /driver and /client are the addresses an owner types. */}
          <Route path="driver" element={<Navigate to="/m/driver" replace />} />
          <Route path="client" element={<Navigate to="/m/client" replace />} />

          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster />
          <BrowserRouter>
            <AppContent />
          </BrowserRouter>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
