import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { lazy, Suspense, useEffect, useState } from "react";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import LandingPage from "./pages/LandingPage";
import RouteGuard from "./components/RouteGuard";

const DriverView = lazy(() => import("./pages/mobile/DriverView"));
const ClientView = lazy(() => import("./pages/mobile/ClientView"));

const Dashboard = lazy(() => import("./pages/Dashboard"));
const PrivacyCenter = lazy(() => import("./pages/PrivacyCenter"));
const SubscriberDashboard = lazy(() => import("./pages/SubscriberDashboard"));
const PlatformOwner = lazy(() => import("./pages/admin/PlatformOwner"));
const OnboardingWizardV56 = lazy(() => import("./components/OnboardingWizardV56"));
const PricingEngine = lazy(() => import("./pages/PricingEngine"));
const IndustryTemplates = lazy(() => import("./pages/IndustryTemplates"));

const RetailDashboard = lazy(() => import("./pages/retail/RetailDashboard"));
const POSCashier = lazy(() => import("./pages/retail/POSCashier"));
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
const Farms = lazy(() => import("./pages/locations/Farms"));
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
const Reports = lazy(() => import("./pages/Reports"));
const Settings = lazy(() => import("./pages/Settings"));

function Loading() {
  return (
    <div className="flex h-64 items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#0052FF] border-t-transparent" />
    </div>
  );
}

function AppContent() {
  const hasToken = Boolean(localStorage.getItem("hrb_token"));
  const [showLanding, setShowLanding] = useState(!hasToken);
  const [isLoggedIn, setIsLoggedIn] = useState(hasToken);
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    const authError = params.get("auth_error");

    if (accessToken && refreshToken) {
      localStorage.setItem("hrb_token", accessToken);
      localStorage.setItem("hrb_refresh", refreshToken);
      window.history.replaceState({}, "", "/");
      fetch("/api/auth/me", { headers: { Authorization: `Bearer ${accessToken}` } })
        .then(response => response.json())
        .then(user => {
          if (!user.role) return;
          sessionStorage.setItem("hrb_role", user.role);
          sessionStorage.setItem("hrb_permissions", JSON.stringify(user.permissions || []));
          sessionStorage.setItem("hrb_company", user.tenantName || "المؤسسة الحالية");
          setIsLoggedIn(true);
          setShowLanding(false);
          navigate(user.role === "admin" ? "/admin/platform" : "/");
        })
        .catch(() => undefined);
    } else if (authError) {
      window.history.replaceState({}, "", "/");
      console.error("[OAuth Error]", authError);
    }
  }, [navigate]);

  useEffect(() => {
    const token = localStorage.getItem("hrb_token");
    if (!token || token === "session_active") return;

    // Check if it's a demo/base64 token (no DB required)
    try {
      const decoded = JSON.parse(atob(token));
      if (decoded?.email && decoded?.role && decoded?.exp > Date.now()) {
        sessionStorage.setItem("hrb_role", decoded.role);
        sessionStorage.setItem("hrb_permissions", JSON.stringify(["*"]));
        sessionStorage.setItem("hrb_company", decoded.tenantName || "HRB");
        setIsLoggedIn(true);
        setShowLanding(false);
        return;
      }
    } catch { /* not a demo token */ }

    fetch("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } })
      .then(response => {
        if (response.ok) return response.json();

        const refreshToken = localStorage.getItem("hrb_refresh");
        if (!refreshToken) throw new Error("no refresh token");

        return fetch("/api/auth/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        }).then(async refreshResponse => {
          if (!refreshResponse.ok) throw new Error("refresh failed");
          const refreshed = await refreshResponse.json();
          localStorage.setItem("hrb_token", refreshed.accessToken);
          localStorage.setItem("hrb_refresh", refreshed.refreshToken);
          return null;
        });
      })
      .then(user => {
        if (!user?.role) return;
        sessionStorage.setItem("hrb_role", user.role);
        sessionStorage.setItem("hrb_permissions", JSON.stringify(user.permissions || []));
      })
      .catch(() => {
        localStorage.removeItem("hrb_token");
        localStorage.removeItem("hrb_refresh");
        sessionStorage.clear();
        setIsLoggedIn(false);
        setShowLanding(true);
      });
  }, []);

  const handleLogin = (_role: string, path: string) => {
    setIsLoggedIn(true);
    setShowLanding(false);
    navigate(path);
  };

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

  if (publicPath === "/privacy") {
    return (
      <Suspense fallback={<Loading />}>
        <PrivacyCenter />
      </Suspense>
    );
  }

  if (!isLoggedIn && publicPath === "/login") {
    return <Login onLogin={handleLogin} />;
  }

  if (showLanding && !isLoggedIn) {
    return <LandingPage onEnter={() => setShowLanding(false)} />;
  }

  if (!isLoggedIn) {
    return <Login onLogin={handleLogin} />;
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
            <Route path="subscriber" element={<SubscriberDashboard />} />
            <Route path="m/client" element={<ClientView />} />
          </Route>

          <Route element={<RouteGuard moduleCode="settings" />}>
            <Route path="onboarding" element={<OnboardingWizardV56 />} />
            <Route path="settings" element={<Settings />} />
          </Route>

          <Route element={<RouteGuard moduleCode="admin" />}>
            <Route path="pricing" element={<PricingEngine />} />
            <Route path="templates" element={<IndustryTemplates />} />
            <Route path="admin" element={<AdminDashboard />} />
            <Route path="admin/platform" element={<PlatformOwner />} />
            <Route path="admin/modules" element={<ModuleManagement />} />
            <Route path="admin/users" element={<Users />} />
            <Route path="admin/roles" element={<Roles />} />
            <Route path="admin/audit-log" element={<AuditLog />} />
            <Route path="admin/tenants" element={<Tenants />} />
            <Route path="admin/command-center" element={<CommandCenter />} />
          </Route>

          <Route element={<RouteGuard moduleCode="logistics" />}>
            <Route path="insurance" element={<InsurancePage />} />
          </Route>

          <Route element={<RouteGuard moduleCode="retail" />}>
            <Route path="retail" element={<RetailDashboard />} />
            <Route path="retail/pos" element={<POSCashier />} />
            <Route path="retail/products" element={<RetailProducts />} />
            <Route path="retail/customers" element={<RetailCustomers />} />
            <Route path="retail/reports" element={<RetailReports />} />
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
            <Route path="logistics/expenses" element={<Expenses />} />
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
          <Route element={<RouteGuard moduleCode="agriculture" />}>
            <Route path="sectors/agriculture" element={<Farms />} />
          </Route>

          <Route path="locations/factories" element={<Navigate to="/sectors/manufacturing" replace />} />
          <Route path="locations/farms" element={<Navigate to="/sectors/agriculture" replace />} />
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
            <Route path="monitoring/goods" element={<Goods />} />
          </Route>

          <Route element={<RouteGuard moduleCode="analytics" />}>
            <Route path="analytics" element={<AnalyticsDashboard />} />
          </Route>
          <Route element={<RouteGuard moduleCode="alerts" />}>
            <Route path="alerts" element={<AlertsCenter />} />
            <Route path="notifications" element={<Notifications />} />
          </Route>
          <Route element={<RouteGuard moduleCode="integrations" />}>
            <Route path="integrations" element={<IntegrationsDashboard />} />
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
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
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
