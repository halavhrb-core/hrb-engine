import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

// ── Layer 1: Home (Marketing / Landing) ──
import LandingPage from "./pages/LandingPage";

// ── Layer 2: Dashboard (Command Center) ──
import Dashboard from "./pages/Dashboard";

// ── Layer 2.5: Sector Hub (Sector Selector) ──
import SectorHub from "./pages/SectorHub";

// ── Layer 3: Business Sectors (Isolated) ──
import LogisticsSector from "./pages/sectors/LogisticsSector";
import AccountingSector from "./pages/sectors/AccountingSector";
import HRSector from "./pages/sectors/HRSector";
import RetailSector from "./pages/sectors/RetailSector";
import InventorySector from "./pages/sectors/InventorySector";
import ProjectsSector from "./pages/sectors/ProjectsSector";
import CRMSector from "./pages/sectors/CRMSector";
import MonitoringSector from "./pages/sectors/MonitoringSector";
import IntegrationsSector from "./pages/sectors/IntegrationsSector";
import AISector from "./pages/sectors/AISector";
import MaintenanceSector from "./pages/sectors/MaintenanceSector";

// ── Legacy / Admin ──
import ReadinessPage from "./pages/ReadinessPage";
import PaymentMethodsPage from './pages/settings/PaymentMethodsPage';
import PrintTemplatesPage from './pages/settings/PrintTemplatesPage';
import ActivityLogPage from './pages/settings/ActivityLogPage';
import SystemSettingsPage from './pages/settings/SystemSettingsPage';
import AIProvidersPage from './pages/settings/AIProvidersPage';
import MicrosoftOAuthPage from './pages/settings/MicrosoftOAuthPage';
import AdminDashboard from "./pages/admin/AdminDashboard";
import PlatformMonitorPage from "./pages/PlatformMonitorPage";

function Router() {
  return (
    <Switch>
      {/* Layer 1: Home */}
      <Route path="/" component={LandingPage} />

      {/* Layer 2: Dashboard */}
      <Route path="/dashboard" component={Dashboard} />

      {/* Layer 2.5: Sector Hub */}
      <Route path="/hub" component={SectorHub} />

      {/* Layer 3: Sectors — each isolated */}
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
      
        <Route path="/settings/payment-methods" component={PaymentMethodsPage} />
        <Route path="/settings/print-templates" component={PrintTemplatesPage} />
        <Route path="/settings/activity-log" component={ActivityLogPage} />
        <Route path="/settings" component={SystemSettingsPage} />
        <Route path="/settings/ai-providers" component={AIProvidersPage} />
        <Route path="/settings/microsoft-oauth" component={MicrosoftOAuthPage} />
        <Route path="/sectors/maintenance" component={MaintenanceSector} />
      <Route path="/sectors/maintenance/:rest*" component={MaintenanceSector} />

      {/* Owner/Admin */}
      <Route path="/admin" component={AdminDashboard} />
      <Route path="/admin/observer" component={AdminDashboard} />
      <Route path="/admin/readiness" component={ReadinessPage} />
      <Route path="/admin/platform-monitor" component={PlatformMonitorPage} />

      {/* 404 */}
      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
        <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Router />
          <Toaster />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
