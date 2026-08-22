import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useState, useEffect, lazy, Suspense } from 'react';
import Layout from './components/Layout';
import Login from './pages/Login';
import LandingPage from './pages/LandingPage';

import RouteGuard from './components/RouteGuard';

const DriverView = lazy(() => import('./pages/mobile/DriverView'));
const ClientView = lazy(() => import('./pages/mobile/ClientView'));

// Lazy load all pages
const Dashboard = lazy(() => import('./pages/Dashboard'));
const SubscriberDashboard = lazy(() => import('./pages/SubscriberDashboard'));
const PlatformOwner = lazy(() => import('./pages/admin/PlatformOwner'));
const ReadinessPage = lazy(() => import('./pages/admin/ReadinessPage'));
// OwnerDashboard merged into PlatformOwner
const ContextMapPage = lazy(() => import('./pages/owner/system/ContextMapPage'));
const BridgesPage = lazy(() => import('./pages/owner/system/BridgesPage'));
const ContractsPage = lazy(() => import('./pages/owner/system/ContractsPage'));
const EvidencePage = lazy(() => import('./pages/owner/evidence/EvidencePage'));
const SchemaRegistryPage = lazy(() => import('./pages/owner/system/SchemaRegistryPage'));
const SensitiveDataPage = lazy(() => import('./pages/owner/security/SensitiveDataPage'));
const DLQPage = lazy(() => import('./pages/owner/reliability/DLQPage'));
const ILMPage = lazy(() => import('./pages/owner/system/ILMPage'));
const DSTPage = lazy(() => import('./pages/owner/reliability/DSTPage'));
const TLAPage = lazy(() => import('./pages/owner/reliability/TLAPage'));
const PropertyTestPage = lazy(() => import('./pages/owner/reliability/PropertyTestPage'));
const ChaosPage = lazy(() => import('./pages/owner/reliability/ChaosPage'));
const EBPFPage = lazy(() => import('./pages/owner/security/eBPFPage'));
const TEEPage = lazy(() => import('./pages/owner/security/TEEPage'));
const AttestationPage = lazy(() => import('./pages/owner/security/AttestationPage'));
const PQCPage = lazy(() => import('./pages/owner/security/PQCPage'));
const OnboardingWizardV56 = lazy(() => import('./components/OnboardingWizardV56'));
const PricingEngine = lazy(() => import('./pages/PricingEngine'));
const IndustryTemplates = lazy(() => import('./pages/IndustryTemplates'));
// Retail
const RetailDashboard = lazy(() => import('./pages/retail/RetailDashboard'));
const SectorHub = lazy(() => import('./pages/SectorHub'));
const AccountingSector = lazy(() => import('./pages/sectors/AccountingSector'));
const LogisticsSector = lazy(() => import('./pages/sectors/LogisticsSector'));
const HRSector = lazy(() => import('./pages/sectors/HRSector'));
const InventorySector = lazy(() => import('./pages/sectors/InventorySector'));
const CRMSector = lazy(() => import('./pages/sectors/CRMSector'));
const ProjectsSector = lazy(() => import('./pages/sectors/ProjectsSector'));
const MonitoringSector = lazy(() => import('./pages/sectors/MonitoringSector'));
const IntegrationsSector = lazy(() => import('./pages/sectors/IntegrationsSector'));
const AISector = lazy(() => import('./pages/sectors/AISector'));
const MaintenanceSector = lazy(() => import('./pages/sectors/MaintenanceSector'));
const AuditReadinessPage = lazy(() => import('./pages/sectors/AuditReadiness'));
const POSCashier = lazy(() => import('./pages/retail/POSCashier'));
const RetailProducts = lazy(() => import('./pages/retail/RetailProducts'));
const RetailCustomers = lazy(() => import('./pages/retail/RetailCustomers'));
const RetailReports = lazy(() => import('./pages/retail/RetailReports'));
// Logistics
const Customers = lazy(() => import('./pages/logistics/Customers'));
const TransportRequests = lazy(() => import('./pages/logistics/TransportRequests'));
const Shipments = lazy(() => import('./pages/logistics/Shipments'));
const Trips = lazy(() => import('./pages/logistics/Trips'));
const Tracking = lazy(() => import('./pages/logistics/Tracking'));
const Fleet = lazy(() => import('./pages/logistics/Fleet'));
const Drivers = lazy(() => import('./pages/logistics/Drivers'));
const Incidents = lazy(() => import('./pages/logistics/Incidents'));
const Expenses = lazy(() => import('./pages/logistics/Expenses'));
// Locations
const LocationsDashboard = lazy(() => import('./pages/locations/LocationsDashboard'));
const Factories = lazy(() => import('./pages/locations/Factories'));
const Farms = lazy(() => import('./pages/locations/Farms'));
const Warehouses = lazy(() => import('./pages/locations/Warehouses'));
const Branches = lazy(() => import('./pages/locations/Branches'));
const Stores = lazy(() => import('./pages/locations/Stores'));

// Inventory
const InventoryDashboard = lazy(() => import('./pages/inventory/InventoryDashboard'));
const InventoryItems = lazy(() => import('./pages/inventory/InventoryItems'));
const InventoryMovements = lazy(() => import('./pages/inventory/InventoryMovements'));
const InventoryStockCount = lazy(() => import('./pages/inventory/InventoryStockCount'));
const SpareParts = lazy(() => import('./pages/inventory/SpareParts'));
const DeadStock = lazy(() => import('./pages/inventory/DeadStock'));

// Monitoring
const MonitoringCenter = lazy(() => import('./pages/monitoring/MonitoringCenter'));
const Sensors = lazy(() => import('./pages/monitoring/Sensors'));
const Cameras = lazy(() => import('./pages/monitoring/Cameras'));
const Goods = lazy(() => import('./pages/monitoring/Goods'));

// Analytics, Alerts, Integrations
const AnalyticsDashboard = lazy(() => import('./pages/analytics/AnalyticsDashboard'));
const AlertsCenter = lazy(() => import('./pages/alerts/AlertsCenter'));
const IntegrationsDashboard = lazy(() => import('./pages/integrations/IntegrationsDashboard'));

// Accounting
const AccountingDashboard = lazy(() => import('./pages/accounting/AccountingDashboard'));
const ChartOfAccounts = lazy(() => import('./pages/accounting/ChartOfAccounts'));
const JournalEntries = lazy(() => import('./pages/accounting/JournalEntries'));
const GeneralLedger = lazy(() => import('./pages/accounting/GeneralLedger'));
const TrialBalance = lazy(() => import('./pages/accounting/TrialBalance'));
const Receivables = lazy(() => import('./pages/accounting/Receivables'));
const Payables = lazy(() => import('./pages/accounting/Payables'));
const BankAccounts = lazy(() => import('./pages/accounting/BankAccounts'));
const CostCenters = lazy(() => import('./pages/accounting/CostCenters'));
const FixedAssets = lazy(() => import('./pages/accounting/FixedAssets'));
const Invoices = lazy(() => import('./pages/accounting/Invoices'));
const TaxZakat = lazy(() => import('./pages/accounting/TaxZakat'));
const FinancialReports = lazy(() => import('./pages/accounting/FinancialReports'));

// Projects
const ProjectsDashboard = lazy(() => import('./pages/projects/ProjectsDashboard'));
const ProjectsList = lazy(() => import('./pages/projects/ProjectsList'));
const Contracts = lazy(() => import('./pages/projects/Contracts'));
const BOQ = lazy(() => import('./pages/projects/BOQ'));
const ProgressClaims = lazy(() => import('./pages/projects/ProgressClaims'));
const Schedule = lazy(() => import('./pages/projects/Schedule'));
const ProjectResources = lazy(() => import('./pages/projects/ProjectResources'));
const QualitySafety = lazy(() => import('./pages/projects/QualitySafety'));

// HR
const HRDashboard = lazy(() => import('./pages/hr/HRDashboard'));
const OrgChart = lazy(() => import('./pages/hr/OrgChart'));
const Employees = lazy(() => import('./pages/hr/Employees'));
const Attendance = lazy(() => import('./pages/hr/Attendance'));
const Leaves = lazy(() => import('./pages/hr/Leaves'));
const Payroll = lazy(() => import('./pages/hr/Payroll'));
const Recruitment = lazy(() => import('./pages/hr/Recruitment'));
const Performance = lazy(() => import('./pages/hr/Performance'));
const Training = lazy(() => import('./pages/hr/Training'));

// Documents
const DocsDashboard = lazy(() => import('./pages/documents/DocsDashboard'));
const Archive = lazy(() => import('./pages/documents/Archive'));
const DocApprovals = lazy(() => import('./pages/documents/DocApprovals'));
const DocSearch = lazy(() => import('./pages/documents/DocSearch'));

// CRM
const CRMDashboard = lazy(() => import('./pages/crm/CRMDashboard'));
const ClientContracts = lazy(() => import('./pages/crm/ClientContracts'));
const Quotations = lazy(() => import('./pages/crm/Quotations'));
const Complaints = lazy(() => import('./pages/crm/Complaints'));

// Warehouse
const WarehouseDashboard = lazy(() => import('./pages/warehouse/WarehouseDashboard'));
const Items = lazy(() => import('./pages/warehouse/Items'));
const StockMovements = lazy(() => import('./pages/warehouse/StockMovements'));
const PurchaseOrders = lazy(() => import('./pages/warehouse/PurchaseOrders'));
const InventoryCount = lazy(() => import('./pages/warehouse/Inventory'));

// Admin
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const Users = lazy(() => import('./pages/admin/Users'));
const Roles = lazy(() => import('./pages/admin/Roles'));
const AuditLog = lazy(() => import('./pages/admin/AuditLog'));
const Tenants = lazy(() => import('./pages/admin/Tenants'));

// Shared
const Notifications = lazy(() => import('./pages/Notifications'));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));

function Loading() {
  // make sure to consider if you need authentication for certain routes
  return (
    <div className="flex items-center justify-center h-64">
      <div className="w-8 h-8 border-4 rounded-full animate-spin border-[#0052FF] border-t-transparent"></div>
    </div>
  );
}

function AppContent() {
  const hasToken = !!localStorage.getItem('hrb_token');
  const [showLanding, setShowLanding] = useState(!hasToken);
  const [isLoggedIn, setIsLoggedIn] = useState(hasToken);
  const navigate = useNavigate();

  // Handle OAuth callback tokens from URL params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    const authError = params.get('auth_error');

    if (accessToken && refreshToken) {
      localStorage.setItem('hrb_token', accessToken);
      localStorage.setItem('hrb_refresh', refreshToken);
      // Clean URL
      window.history.replaceState({}, '', '/');
      // Fetch user info
      fetch('/api/auth/me', { headers: { Authorization: `Bearer ${accessToken}` } })
        .then(r => r.json())
        .then(user => {
          if (user.role) {
            sessionStorage.setItem('hrb_role', user.role);
            sessionStorage.setItem('hrb_permissions', JSON.stringify(user.permissions || []));
            sessionStorage.setItem('hrb_company', 'برق غيث لإدارة الأعمال');
            setIsLoggedIn(true);
            setShowLanding(false);
            if (user.role === 'admin') navigate('/admin/platform');
            else navigate('/');
          }
        })
        .catch(() => {});
    } else if (authError) {
      window.history.replaceState({}, '', '/');
      console.error('[OAuth Error]', authError);
    }
  }, []);

  // Verify existing token on mount
  useEffect(() => {
    const token = localStorage.getItem('hrb_token');
    if (token && token !== 'session_active') {
      fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })
        .then(r => {
          if (!r.ok) {
            // Try refresh
            const refresh = localStorage.getItem('hrb_refresh');
            if (refresh) {
              return fetch('/api/auth/refresh', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ refreshToken: refresh }),
              }).then(rr => {
                if (rr.ok) return rr.json();
                throw new Error('refresh failed');
              }).then(data => {
                localStorage.setItem('hrb_token', data.accessToken);
                localStorage.setItem('hrb_refresh', data.refreshToken);
              });
            }
            throw new Error('no refresh');
          }
        })
        .catch(() => {
          // Token invalid and refresh failed — clear and show login
          localStorage.removeItem('hrb_token');
          localStorage.removeItem('hrb_refresh');
          sessionStorage.clear();
          setIsLoggedIn(false);
          setShowLanding(true);
        });
    }
  }, []);

  const handleLogin = (role: string, path: string) => {
    setIsLoggedIn(true);
    setShowLanding(false);
    navigate(path);
  };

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
          <Route path="subscriber" element={<SubscriberDashboard />} />
          <Route path="onboarding" element={<OnboardingWizardV56 />} />
          <Route path="pricing" element={<PricingEngine />} />
          <Route path="templates" element={<IndustryTemplates />} />
          <Route path="admin/platform" element={<RouteGuard><PlatformOwner /></RouteGuard>} />
          <Route path="admin/readiness" element={<RouteGuard><ReadinessPage /></RouteGuard>} />
          {/* L99 Task 4/6 — BND-30→45 */}
          <Route path="owner" element={<RouteGuard><PlatformOwner /></RouteGuard>} />
          <Route path="owner/system/contexts" element={<RouteGuard><ContextMapPage /></RouteGuard>} />
          <Route path="owner/system/bridges" element={<RouteGuard><BridgesPage /></RouteGuard>} />
          <Route path="owner/system/contracts" element={<RouteGuard><ContractsPage /></RouteGuard>} />
          <Route path="owner/evidence" element={<RouteGuard><EvidencePage /></RouteGuard>} />
          <Route path="owner/system/schema-registry" element={<RouteGuard><SchemaRegistryPage /></RouteGuard>} />
          <Route path="owner/security/sensitive" element={<RouteGuard><SensitiveDataPage /></RouteGuard>} />
          <Route path="owner/reliability/dlq" element={<RouteGuard><DLQPage /></RouteGuard>} />
          <Route path="owner/system/ilm" element={<RouteGuard><ILMPage /></RouteGuard>} />
          <Route path="owner/reliability/dst" element={<RouteGuard><DSTPage /></RouteGuard>} />
          <Route path="owner/reliability/tla" element={<RouteGuard><TLAPage /></RouteGuard>} />
          <Route path="owner/reliability/property-test" element={<RouteGuard><PropertyTestPage /></RouteGuard>} />
          <Route path="owner/reliability/chaos" element={<RouteGuard><ChaosPage /></RouteGuard>} />
          <Route path="owner/security/ebpf" element={<RouteGuard><EBPFPage /></RouteGuard>} />
          <Route path="owner/security/tee" element={<RouteGuard><TEEPage /></RouteGuard>} />
          <Route path="owner/security/attestation" element={<RouteGuard><AttestationPage /></RouteGuard>} />
          <Route path="owner/security/pqc" element={<RouteGuard><PQCPage /></RouteGuard>} />
          <Route path="retail" element={<RetailDashboard />} />
          <Route path="retail/pos" element={<POSCashier />} />
          <Route path="retail/products" element={<RetailProducts />} />
          <Route path="retail/customers" element={<RetailCustomers />} />
          <Route path="retail/reports" element={<RetailReports />} />
          <Route path="logistics/customers" element={<Customers />} />
          <Route path="logistics/transport-requests" element={<TransportRequests />} />
          <Route path="logistics/shipments" element={<Shipments />} />
          <Route path="logistics/trips" element={<Trips />} />
          <Route path="logistics/tracking" element={<Tracking />} />
          <Route path="logistics/fleet" element={<Fleet />} />
          <Route path="logistics/drivers" element={<Drivers />} />
          <Route path="logistics/incidents" element={<Incidents />} />
          <Route path="logistics/expenses" element={<Expenses />} />
          <Route path="locations" element={<LocationsDashboard />} />
          <Route path="locations/factories" element={<Factories />} />
          <Route path="locations/farms" element={<Farms />} />
          <Route path="locations/warehouses" element={<Warehouses />} />
          <Route path="locations/branches" element={<Branches />} />
          <Route path="locations/stores" element={<Stores />} />
          <Route path="inventory" element={<InventoryDashboard />} />
          <Route path="inventory/items" element={<InventoryItems />} />
          <Route path="inventory/movements" element={<InventoryMovements />} />
          <Route path="inventory/count" element={<InventoryStockCount />} />
          <Route path="inventory/spare-parts" element={<SpareParts />} />
          <Route path="inventory/dead-stock" element={<DeadStock />} />
          <Route path="monitoring" element={<MonitoringCenter />} />
          <Route path="monitoring/sensors" element={<Sensors />} />
          <Route path="monitoring/cameras" element={<Cameras />} />
          <Route path="monitoring/goods" element={<Goods />} />
          <Route path="analytics" element={<RouteGuard><AnalyticsDashboard /></RouteGuard>} />
          <Route path="alerts" element={<RouteGuard><AlertsCenter /></RouteGuard>} />
          <Route path="integrations" element={<RouteGuard><IntegrationsDashboard /></RouteGuard>} />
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
          <Route path="projects" element={<ProjectsDashboard />} />
          <Route path="projects/list" element={<ProjectsList />} />
          <Route path="projects/contracts" element={<Contracts />} />
          <Route path="projects/boq" element={<BOQ />} />
          <Route path="projects/progress-claims" element={<ProgressClaims />} />
          <Route path="projects/schedule" element={<Schedule />} />
          <Route path="projects/resources" element={<ProjectResources />} />
          <Route path="projects/quality-safety" element={<QualitySafety />} />
          <Route path="hr" element={<HRDashboard />} />
          <Route path="hr/org-chart" element={<OrgChart />} />
          <Route path="hr/employees" element={<Employees />} />
          <Route path="hr/attendance" element={<Attendance />} />
          <Route path="hr/leaves" element={<Leaves />} />
          <Route path="hr/payroll" element={<Payroll />} />
          <Route path="hr/recruitment" element={<Recruitment />} />
          <Route path="hr/performance" element={<Performance />} />
          <Route path="hr/training" element={<Training />} />
          <Route path="documents" element={<DocsDashboard />} />
          <Route path="documents/archive" element={<Archive />} />
          <Route path="documents/approvals" element={<DocApprovals />} />
          <Route path="documents/search" element={<DocSearch />} />
          <Route path="crm" element={<CRMDashboard />} />
          <Route path="crm/contracts" element={<ClientContracts />} />
          <Route path="crm/quotations" element={<Quotations />} />
          <Route path="crm/complaints" element={<Complaints />} />
          <Route path="warehouse" element={<WarehouseDashboard />} />
          <Route path="warehouse/items" element={<Items />} />
          <Route path="warehouse/movements" element={<StockMovements />} />
          <Route path="warehouse/purchase-orders" element={<PurchaseOrders />} />
          <Route path="warehouse/inventory" element={<InventoryCount />} />
          <Route path="admin" element={<AdminDashboard />} />
          <Route path="admin/users" element={<RouteGuard><Users /></RouteGuard>} />
          <Route path="admin/roles" element={<RouteGuard><Roles /></RouteGuard>} />
          <Route path="admin/audit-log" element={<RouteGuard><AuditLog /></RouteGuard>} />
          <Route path="admin/tenants" element={<RouteGuard><Tenants /></RouteGuard>} />
          {/* Sectors Hub + Manus Sector Pages */}
          <Route path="hub" element={<SectorHub />} />
          <Route path="audit-readiness" element={<AuditReadinessPage />} />
          <Route path="sectors/audit-readiness" element={<AuditReadinessPage />} />
          <Route path="sectors/accounting" element={<AccountingSector />} />
          <Route path="sectors/accounting/*" element={<AccountingSector />} />
          <Route path="sectors/logistics" element={<LogisticsSector />} />
          <Route path="sectors/logistics/*" element={<LogisticsSector />} />
          <Route path="sectors/hr" element={<HRSector />} />
          <Route path="sectors/hr/*" element={<HRSector />} />
          <Route path="sectors/inventory" element={<InventorySector />} />
          <Route path="sectors/inventory/*" element={<InventorySector />} />
          <Route path="sectors/crm" element={<CRMSector />} />
          <Route path="sectors/crm/*" element={<CRMSector />} />
          <Route path="sectors/projects" element={<ProjectsSector />} />
          <Route path="sectors/projects/*" element={<ProjectsSector />} />
          <Route path="sectors/monitoring" element={<MonitoringSector />} />
          <Route path="sectors/monitoring/*" element={<MonitoringSector />} />
          <Route path="sectors/integrations" element={<IntegrationsSector />} />
          <Route path="sectors/integrations/*" element={<IntegrationsSector />} />
          <Route path="sectors/ai" element={<AISector />} />
          <Route path="sectors/ai/*" element={<AISector />} />
          <Route path="sectors/maintenance" element={<MaintenanceSector />} />
          <Route path="sectors/maintenance/*" element={<MaintenanceSector />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="reports" element={<Reports />} />
          <Route path="settings" element={<Settings />} />
          <Route path="m/driver" element={<DriverView />} />
          <Route path="m/client" element={<ClientView />} />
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
const MatchingSector = lazy(() => import('./pages/sectors/MatchingSector'));
          <Route path="sectors/matching" element={<MatchingSector />} />
