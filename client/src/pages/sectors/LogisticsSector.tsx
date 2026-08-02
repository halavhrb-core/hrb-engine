import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { Truck, Package, MapPin, Users, AlertTriangle, DollarSign, FileText } from "lucide-react";
import Fleet from "@/pages/logistics/Fleet";
import LogisticsShipments from "@/pages/logistics/Shipments";
import LogisticsTrips from "@/pages/logistics/Trips";
import LogisticsCustomers from "@/pages/logistics/Customers";
import Drivers from "@/pages/logistics/Drivers";

const NAV_ITEMS = [
  { path: "/sectors/logistics", label: "نظرة عامة", icon: Truck },
  { path: "/sectors/logistics/fleet", label: "إدارة الأسطول", icon: Truck },
  { path: "/sectors/logistics/drivers", label: "السائقون", icon: Users },
  { path: "/sectors/logistics/shipments", label: "الشحنات", icon: Package },
  { path: "/sectors/logistics/trips", label: "الرحلات", icon: MapPin },
  { path: "/sectors/logistics/customers", label: "العملاء", icon: Users },
];

function LogisticsOverview() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">قطاع اللوجستيات</h1>
        <p className="text-muted-foreground text-sm mt-1">إدارة متكاملة للأسطول والشحنات والسائقين والرحلات</p>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "الأسطول", path: "/sectors/logistics/fleet", icon: Truck, color: "from-blue-500 to-blue-700", desc: "إدارة المركبات والصيانة" },
          { label: "الشحنات", path: "/sectors/logistics/shipments", icon: Package, color: "from-green-500 to-green-700", desc: "تتبع وإدارة الشحنات" },
          { label: "الرحلات", path: "/sectors/logistics/trips", icon: MapPin, color: "from-purple-500 to-purple-700", desc: "جدولة وإدارة الرحلات" },
          { label: "العملاء", path: "/sectors/logistics/customers", icon: Users, color: "from-amber-500 to-amber-700", desc: "إدارة بيانات العملاء" },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <a key={card.path} href={card.path} className="group block p-5 rounded-2xl border border-border bg-card hover:shadow-md hover:-translate-y-0.5 transition-all cursor-pointer">
              <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${card.color} flex items-center justify-center mb-3`}>
                <Icon className="w-5 h-5 text-white" />
              </div>
              <h3 className="font-bold text-foreground text-sm mb-1">{card.label}</h3>
              <p className="text-xs text-muted-foreground">{card.desc}</p>
            </a>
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
    return <LogisticsOverview />;
  };
  return (
    <SectorLayout
      sectorName="اللوجستيات"
      sectorColor="from-blue-600 to-blue-800"
      navItems={NAV_ITEMS}
      sectorIcon={Truck}
    >
      {renderContent()}
    </SectorLayout>
  );
}
