import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { Package, ArrowLeftRight, BarChart3, Wrench, AlertTriangle, ClipboardList } from "lucide-react";
import InventoryDashboard from "@/pages/inventory/InventoryDashboard";
import SpareParts from "@/pages/inventory/SpareParts";

const NAV_ITEMS = [
  { path: "/sectors/inventory", label: "نظرة عامة", icon: Package },
  { path: "/sectors/inventory/items", label: "الأصناف", icon: Package },
  { path: "/sectors/inventory/movements", label: "الحركات", icon: ArrowLeftRight },
  { path: "/sectors/inventory/spare-parts", label: "قطع الغيار", icon: Wrench },
  { path: "/sectors/inventory/stock-count", label: "الجرد", icon: ClipboardList },
  { path: "/sectors/inventory/dead-stock", label: "البضاعة الراكدة", icon: AlertTriangle },
  { path: "/sectors/inventory/reports", label: "التقارير", icon: BarChart3 },
];

export default function InventorySector() {
  const [location] = useLocation();
  const renderContent = () => {
    if (location === "/sectors/inventory/spare-parts") return <SpareParts />;
    return <InventoryDashboard />;
  };
  return (
    <SectorLayout sectorName="المستودعات والمخزون" sectorColor="from-cyan-600 to-cyan-800" navItems={NAV_ITEMS} sectorIcon={Package}>
      {renderContent()}
    </SectorLayout>
  );
}
