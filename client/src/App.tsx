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
