import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import LandingPage from "./pages/LandingPage";
import Dashboard from "./pages/Dashboard";
import ShipmentsPage from "./pages/ShipmentsPage";
import VehiclesPage from "./pages/VehiclesPage";
import CustomersPage from "./pages/CustomersPage";
import EmployeesPage from "./pages/EmployeesPage";
import InvoicesPage from "./pages/InvoicesPage";
import SparePartsPage from "./pages/SparePartsPage";
import TripsPage from "./pages/TripsPage";
import ReadinessPage from "./pages/ReadinessPage";
import Fleet from "./pages/logistics/Fleet";
import Drivers from "./pages/logistics/Drivers";
import LogisticsShipments from "./pages/logistics/Shipments";
import LogisticsTrips from "./pages/logistics/Trips";
import LogisticsCustomers from "./pages/logistics/Customers";
import HRDashboard from "./pages/hr/HRDashboard";
import HREmployees from "./pages/hr/Employees";
import RetailDashboard from "./pages/retail/RetailDashboard";
import POSCashier from "./pages/retail/POSCashier";
import InventoryDashboard from "./pages/inventory/InventoryDashboard";
import SpareParts from "./pages/inventory/SpareParts";
import ProjectsDashboard from "./pages/projects/ProjectsDashboard";
import CRMDashboard from "./pages/crm/CRMDashboard";
import MonitoringCenter from "./pages/monitoring/MonitoringCenter";
import IntegrationsDashboard from "./pages/integrations/IntegrationsDashboard";
import AISettingsPage from "./pages/AISettingsPage";
function Router() {
  return (
    <Switch>
      <Route path="/" component={LandingPage} />
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/shipments" component={ShipmentsPage} />
      <Route path="/vehicles" component={VehiclesPage} />
      <Route path="/customers" component={CustomersPage} />
      <Route path="/employees" component={EmployeesPage} />
      <Route path="/invoices" component={InvoicesPage} />
      <Route path="/spare-parts" component={SparePartsPage} />
      <Route path="/trips" component={TripsPage} />
      <Route path="/admin/readiness" component={ReadinessPage} />
      {/* Logistics */}
      <Route path="/logistics/fleet" component={Fleet} />
      <Route path="/logistics/drivers" component={Drivers} />
      <Route path="/logistics/shipments" component={LogisticsShipments} />
      <Route path="/logistics/trips" component={LogisticsTrips} />
      <Route path="/logistics/customers" component={LogisticsCustomers} />
      {/* HR */}
      <Route path="/hr" component={HRDashboard} />
      <Route path="/hr/employees" component={HREmployees} />
      {/* Retail */}
      <Route path="/retail" component={RetailDashboard} />
      <Route path="/retail/pos" component={POSCashier} />
      {/* Inventory */}
      <Route path="/inventory" component={InventoryDashboard} />
      <Route path="/inventory/spare-parts" component={SpareParts} />
      {/* Projects */}
      <Route path="/projects" component={ProjectsDashboard} />
      {/* CRM */}
      <Route path="/crm" component={CRMDashboard} />
      {/* Monitoring */}
      <Route path="/monitoring" component={MonitoringCenter} />
      {/* Integrations */}
      <Route path="/integrations" component={IntegrationsDashboard} />
      {/* Settings */}
      <Route path="/settings/ai" component={AISettingsPage} />
      <Route path="/404" component={NotFound} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark">
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
