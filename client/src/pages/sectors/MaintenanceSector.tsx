import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { Wrench, Package, ClipboardList, BarChart3, Settings, AlertTriangle } from "lucide-react";
import SpareParts from "@/pages/inventory/SpareParts";

const NAV_ITEMS = [
  { path: "/sectors/maintenance", label: "لوحة الصيانة", icon: Wrench },
  { path: "/sectors/maintenance/spare-parts", label: "قطع الغيار", icon: Package },
  { path: "/sectors/maintenance/orders", label: "أوامر الصيانة", icon: ClipboardList },
  { path: "/sectors/maintenance/assets", label: "الأصول الثابتة", icon: Settings },
  { path: "/sectors/maintenance/reports", label: "التقارير", icon: BarChart3 },
];

function MaintenanceOverview() {
  const [, navigate] = useLocation();
  return (
    <div className="p-4">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 bg-orange-600 rounded-xl flex items-center justify-center">
          <Wrench size={20} className="text-white" />
        </div>
        <div>
          <h2 className="text-base font-bold text-gray-900">الصيانة والأصول</h2>
          <p className="text-xs text-gray-500">إدارة قطع الغيار وأوامر الصيانة</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {NAV_ITEMS.slice(1).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className="bg-white border border-gray-200 rounded-2xl p-4 flex flex-col items-center gap-2 hover:border-orange-300 hover:bg-orange-50 transition-colors active:scale-95 shadow-sm"
            >
              <div className="w-12 h-12 bg-orange-600 rounded-xl flex items-center justify-center shadow-md">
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

export default function MaintenanceSector() {
  const [location] = useLocation();
  const renderContent = () => {
    if (location === "/sectors/maintenance/spare-parts") return <SpareParts />;
    return <MaintenanceOverview />;
  };
  return (
    <SectorLayout sectorName="الصيانة والأصول" sectorColor="from-orange-600 to-orange-800" navItems={NAV_ITEMS} sectorIcon={Wrench}>
      {renderContent()}
    </SectorLayout>
  );
}
