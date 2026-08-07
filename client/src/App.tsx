import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { lazy, Suspense } from "react";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import OwnerQuickAccess from "./components/OwnerQuickAccess";
import { ThemeProvider } from "./contexts/ThemeContext";

const LandingPage = lazy(() => import("./pages/LandingPage"));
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

function Router() {
  return (
    <Switch>
      <Route path="/" component={LandingPage} />
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/hub" component={SectorHub} />
      <Route path="/subscription" component={SubscriberDashboard} />
      <Route path="/privacy" component={PrivacyCenter} />

      {/* ─── Unified Workspace Routes ─── */}
      <Route path="/workspace" component={UnifiedWorkspace} />
      <Route path="/command" component={CommandCenter} />
      <Route path="/tasks" component={TaskCenter} />
      <Route path="/live" component={LiveOperations} />
      <Route path="/reports" component={ReportsCenter} />

      {/* ─── Sector Routes ─── */}
      <Route path="/sectors/logistics" component={LogisticsSector} />
      <Route path="/sectors/logistics/:rest*" component={LogisticsSector} />
      <Route path="/sectors/accounting" component={AccountingSector} />
      <Route path="/sectors/accounting/:rest*" component={AccountingSector} />
      <Route path="/sectors/hr" component={HRSector} />
      <Route path="/sectors/hr/:rest*" component={HRSector} />
      <Route path="/sectors/retail" component={RetailSector} />
      <Route path="/sectors/retail/:rest*" component={RetailSector} />
      <Route path="/sectors/inventory" component={InventorySector} />
      <Route path="/sectors/inventory/:rest*" component={InventorySector} />
      <Route path="/sectors/projects" component={ProjectsSector} />
      <Route path="/sectors/projects/:rest*" component={ProjectsSector} />
      <Route path="/sectors/crm" component={CRMSector} />
      <Route path="/sectors/crm/:rest*" component={CRMSector} />
      <Route path="/sectors/monitoring" component={MonitoringSector} />
      <Route path="/sectors/monitoring/:rest*" component={MonitoringSector} />
      <Route path="/sectors/integrations" component={IntegrationsSector} />
      <Route path="/sectors/integrations/:rest*" component={IntegrationsSector} />
      <Route path="/sectors/ai" component={AISector} />
      <Route path="/sectors/ai/:rest*" component={AISector} />
      <Route path="/sectors/maintenance" component={MaintenanceSector} />
      <Route path="/sectors/maintenance/:rest*" component={MaintenanceSector} />

      {/* ─── Settings Routes ─── */}
      <Route path="/settings/payment-methods" component={PaymentMethodsPage} />
      <Route path="/settings/print-templates" component={PrintTemplatesPage} />
      <Route path="/settings/activity-log" component={ActivityLogPage} />
      <Route path="/settings/ai-providers" component={AIProvidersPage} />
      <Route path="/settings/microsoft-oauth" component={MicrosoftOAuthPage} />
      <Route path="/settings" component={SystemSettingsPage} />

      {/* ─── Admin Routes ─── */}
      <Route path="/admin/readiness" component={ReadinessPage} />
      <Route path="/admin/platform" component={PlatformOwner} />
      <Route path="/admin/agents" component={AgentConsole} />
      <Route path="/admin/sources" component={SourceManager} />
      <Route path="/admin/capabilities" component={CapabilityMatrix} />
      <Route path="/admin/new-service" component={ServiceTemplateWizard} />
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
