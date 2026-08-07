import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { Truck, Package, MapPin, Users, User, Navigation, DollarSign, FileText, ArrowLeftRight } from "lucide-react";
import Fleet from "@/pages/logistics/Fleet";
import LogisticsShipments from "@/pages/logistics/Shipments";
import LogisticsTrips from "@/pages/logistics/Trips";
import LogisticsCustomers from "@/pages/logistics/Customers";
import Drivers from "@/pages/logistics/Drivers";
import Tracking from "@/pages/logistics/Tracking";
import TransportRequests from "@/pages/logistics/TransportRequests";
import Expenses from "@/pages/logistics/Expenses";
import LinkedTransactions from "@/pages/logistics/LinkedTransactions";

const NAV_ITEMS = [
  { path: "/sectors/logistics", label: "الرحلات", icon: MapPin },
  { path: "/sectors/logistics/shipments", label: "الشحنات", icon: Package },
  { path: "/sectors/logistics/fleet", label: "الأسطول", icon: Truck },
  { path: "/sectors/logistics/tracking", label: "التتبع المباشر", icon: Navigation },
  { path: "/sectors/logistics/customers", label: "العملاء", icon: Users },
  { path: "/sectors/logistics/drivers", label: "السائقون", icon: User },
  { path: "/sectors/logistics/expenses", label: "المصروفات", icon: DollarSign },
  { path: "/sectors/logistics/requests", label: "طلبات النقل", icon: FileText },
  { path: "/sectors/logistics/linked", label: "الحركات المرتبطة", icon: ArrowLeftRight },
];

function LogisticsOverview() {
  const [, navigate] = useLocation();
  return (
    <div className="p-4">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center">
          <Truck size={20} className="text-white" />
        </div>
        <div>
          <h2 className="text-base font-bold text-gray-900">اللوجستيات والنقل</h2>
          <p className="text-xs text-gray-500">12 وحدة متاحة</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className="bg-white border border-gray-200 rounded-2xl p-4 flex flex-col items-center gap-2 hover:border-blue-300 hover:bg-blue-50 transition-colors active:scale-95 shadow-sm"
            >
              <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center shadow-md">
                <Icon size={22} className="text-white" />
              </div>
              <span className="text-sm font-medium text-gray-800">{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function LogisticsSector() {
  const [location] = useLocation();
  const renderContent = () => {
    if (location === "/sectors/logistics/fleet") return <Fleet />;
    if (location === "/sectors/logistics/drivers") return <Drivers />;
    if (location === "/sectors/logistics/shipments") return <LogisticsShipments />;
    if (location === "/sectors/logistics/trips") return <LogisticsTrips />;
    if (location === "/sectors/logistics/customers") return <LogisticsCustomers />;
    if (location === "/sectors/logistics/tracking") return <Tracking />;
    if (location === "/sectors/logistics/requests") return <TransportRequests />;
    if (location === "/sectors/logistics/expenses") return <Expenses />;
    if (location === "/sectors/logistics/linked") return <LinkedTransactions />;
    return <LogisticsOverview />;
  };
  return (
    <SectorLayout
      sectorName="اللوجستيات والنقل"
      sectorColor="from-blue-600 to-blue-800"
      navItems={NAV_ITEMS}
      sectorIcon={Truck}
    >
      {renderContent()}
    </SectorLayout>
  );
}
