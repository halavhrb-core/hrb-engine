import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { lazy, Suspense } from "react";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import OwnerQuickAccess from "./components/OwnerQuickAccess";
import { ThemeProvider } from "./contexts/ThemeContext";
import AuthGuard, { AdminGuard } from "./components/AuthGuard";

const LandingPage = lazy(() => import("./pages/LandingPage"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const SectorHub = lazy(() => import("./pages/SectorHub"));
const SubscriberDashboard = lazy(() => import("./pages/SubscriberDashboard"));
const PrivacyCenter = lazy(() => import("./pages/PrivacyCenter"));

// ─── Unified Workspace Pages ───
const UnifiedWorkspace = lazy(() => import("./pages/UnifiedWorkspace"));
const CommandCenter = lazy(() => import("./pages/CommandCenter"));
const TaskCenter = lazy(() => import("./pages/TaskCenter"));
const LiveOperations = lazy(() => import("./pages/LiveOperations"));
const ReportsCenter = lazy(() => import("./pages/ReportsCenter"));

// ─── Sector Pages ───
const LogisticsSector = lazy(() => import("./pages/sectors/LogisticsSector"));
const AccountingSector = lazy(() => import("./pages/sectors/AccountingSector"));
const HRSector = lazy(() => import("./pages/sectors/HRSector"));
const RetailSector = lazy(() => import("./pages/sectors/RetailSector"));
const InventorySector = lazy(() => import("./pages/sectors/InventorySector"));
const ProjectsSector = lazy(() => import("./pages/sectors/ProjectsSector"));
const CRMSector = lazy(() => import("./pages/sectors/CRMSector"));
const MonitoringSector = lazy(() => import("./pages/sectors/MonitoringSector"));
const IntegrationsSector = lazy(() => import("./pages/sectors/IntegrationsSector"));
const AISector = lazy(() => import("./pages/sectors/AISector"));
const MaintenanceSector = lazy(() => import("./pages/sectors/MaintenanceSector"));

// ─── Admin Pages ───
const ReadinessPage = lazy(() => import("./pages/ReadinessPage"));
const PlatformOwner = lazy(() => import("./pages/admin/PlatformOwner"));
const SourceManager = lazy(() => import("./pages/admin/SourceManager"));
const AgentConsole = lazy(() => import("./pages/admin/AgentConsole"));
const CapabilityMatrix = lazy(() => import("./pages/admin/CapabilityMatrix"));
const ServiceTemplateWizard = lazy(() => import("./pages/admin/ServiceTemplateWizard"));

// ─── Settings Pages ───
const PaymentMethodsPage = lazy(() => import("./pages/settings/PaymentMethodsPage"));
const PrintTemplatesPage = lazy(() => import("./pages/settings/PrintTemplatesPage"));
const ActivityLogPage = lazy(() => import("./pages/settings/ActivityLogPage"));
const SystemSettingsPage = lazy(() => import("./pages/settings/SystemSettingsPage"));
const AIProvidersPage = lazy(() => import("./pages/settings/AIProvidersPage"));
const MicrosoftOAuthPage = lazy(() => import("./pages/settings/MicrosoftOAuthPage"));
const NotFound = lazy(() => import("@/pages/NotFound"));

function RouteLoading() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-background px-6" dir="rtl" role="status" aria-live="polite" aria-label="جاري تحميل الصفحة">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="h-10 w-10 rounded-full border-2 border-primary/25 border-t-primary animate-spin" aria-hidden="true" />
        <div>
          <p className="font-semibold text-foreground">جاري تحميل القسم</p>
          <p className="mt-1 text-sm text-muted-foreground">يتم تحميل الأدوات المطلوبة فقط</p>
        </div>
      </div>
    </main>
  );
}

/** Wrapper: Protected route (requires auth) */
function Protected({ children, permission }: { children: React.ReactNode; permission?: string }) {
  return <AuthGuard requiredPermission={permission}>{children}</AuthGuard>;
}

/** Wrapper: Admin route (requires admin/owner role) */
function Admin({ children }: { children: React.ReactNode }) {
  return <AdminGuard>{children}</AdminGuard>;
}

function Router() {
  return (
    <Switch>
      {/* ─── Public Routes ─── */}
      <Route path="/" component={LandingPage} />
      <Route path="/login" component={LoginPage} />
      <Route path="/privacy" component={PrivacyCenter} />

      {/* ─── Protected: Core Dashboard ─── */}
      <Route path="/dashboard">{() => <Protected><Dashboard /></Protected>}</Route>
      <Route path="/hub">{() => <Protected><SectorHub /></Protected>}</Route>
      <Route path="/subscription">{() => <Protected><SubscriberDashboard /></Protected>}</Route>

      {/* ─── Protected: Unified Workspace ─── */}
      <Route path="/workspace">{() => <Protected><UnifiedWorkspace /></Protected>}</Route>
      <Route path="/command">{() => <Protected><CommandCenter /></Protected>}</Route>
      <Route path="/tasks">{() => <Protected><TaskCenter /></Protected>}</Route>
      <Route path="/live">{() => <Protected><LiveOperations /></Protected>}</Route>
      <Route path="/reports">{() => <Protected><ReportsCenter /></Protected>}</Route>

      {/* ─── Protected: Sector Routes ─── */}
      <Route path="/sectors/logistics/:rest*">{() => <Protected permission="logistics"><LogisticsSector /></Protected>}</Route>
      <Route path="/sectors/logistics">{() => <Protected permission="logistics"><LogisticsSector /></Protected>}</Route>
      <Route path="/sectors/accounting/:rest*">{() => <Protected permission="accounting"><AccountingSector /></Protected>}</Route>
      <Route path="/sectors/accounting">{() => <Protected permission="accounting"><AccountingSector /></Protected>}</Route>
      <Route path="/sectors/hr/:rest*">{() => <Protected permission="hr"><HRSector /></Protected>}</Route>
      <Route path="/sectors/hr">{() => <Protected permission="hr"><HRSector /></Protected>}</Route>
      <Route path="/sectors/retail/:rest*">{() => <Protected permission="retail"><RetailSector /></Protected>}</Route>
      <Route path="/sectors/retail">{() => <Protected permission="retail"><RetailSector /></Protected>}</Route>
      <Route path="/sectors/inventory/:rest*">{() => <Protected permission="inventory"><InventorySector /></Protected>}</Route>
      <Route path="/sectors/inventory">{() => <Protected permission="inventory"><InventorySector /></Protected>}</Route>
      <Route path="/sectors/projects/:rest*">{() => <Protected permission="projects"><ProjectsSector /></Protected>}</Route>
      <Route path="/sectors/projects">{() => <Protected permission="projects"><ProjectsSector /></Protected>}</Route>
      <Route path="/sectors/crm/:rest*">{() => <Protected permission="crm"><CRMSector /></Protected>}</Route>
      <Route path="/sectors/crm">{() => <Protected permission="crm"><CRMSector /></Protected>}</Route>
      <Route path="/sectors/monitoring/:rest*">{() => <Protected permission="monitoring"><MonitoringSector /></Protected>}</Route>
      <Route path="/sectors/monitoring">{() => <Protected permission="monitoring"><MonitoringSector /></Protected>}</Route>
      <Route path="/sectors/integrations/:rest*">{() => <Protected permission="integrations"><IntegrationsSector /></Protected>}</Route>
      <Route path="/sectors/integrations">{() => <Protected permission="integrations"><IntegrationsSector /></Protected>}</Route>
      <Route path="/sectors/ai/:rest*">{() => <Protected permission="ai"><AISector /></Protected>}</Route>
      <Route path="/sectors/ai">{() => <Protected permission="ai"><AISector /></Protected>}</Route>
      <Route path="/sectors/maintenance/:rest*">{() => <Protected permission="maintenance"><MaintenanceSector /></Protected>}</Route>
      <Route path="/sectors/maintenance">{() => <Protected permission="maintenance"><MaintenanceSector /></Protected>}</Route>

      {/* ─── Protected: Settings ─── */}
      <Route path="/settings/payment-methods">{() => <Protected><PaymentMethodsPage /></Protected>}</Route>
      <Route path="/settings/print-templates">{() => <Protected><PrintTemplatesPage /></Protected>}</Route>
      <Route path="/settings/activity-log">{() => <Protected><ActivityLogPage /></Protected>}</Route>
      <Route path="/settings/ai-providers">{() => <Protected><AIProvidersPage /></Protected>}</Route>
      <Route path="/settings/microsoft-oauth">{() => <Protected><MicrosoftOAuthPage /></Protected>}</Route>
      <Route path="/settings">{() => <Protected><SystemSettingsPage /></Protected>}</Route>

      {/* ─── Admin Routes (requires admin/owner role) ─── */}
      <Route path="/admin/readiness">{() => <Admin><ReadinessPage /></Admin>}</Route>
      <Route path="/admin/platform">{() => <Admin><PlatformOwner /></Admin>}</Route>
      <Route path="/admin/agents">{() => <Admin><AgentConsole /></Admin>}</Route>
      <Route path="/admin/sources">{() => <Admin><SourceManager /></Admin>}</Route>
      <Route path="/admin/capabilities">{() => <Admin><CapabilityMatrix /></Admin>}</Route>
      <Route path="/admin/new-service">{() => <Admin><ServiceTemplateWizard /></Admin>}</Route>

      {/* ─── 404 ─── */}
      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Suspense fallback={<RouteLoading />}><Router /></Suspense>
          <OwnerQuickAccess />
          <Toaster />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
