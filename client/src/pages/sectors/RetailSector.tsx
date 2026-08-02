import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { ShoppingCart, Package, Users, FileText, BarChart3, Tag } from "lucide-react";
import RetailDashboard from "@/pages/retail/RetailDashboard";
import POSCashier from "@/pages/retail/POSCashier";

const NAV_ITEMS = [
  { path: "/sectors/retail", label: "نظرة عامة", icon: ShoppingCart },
  { path: "/sectors/retail/pos", label: "نقطة البيع (POS)", icon: ShoppingCart },
  { path: "/sectors/retail/products", label: "المنتجات", icon: Package },
  { path: "/sectors/retail/customers", label: "العملاء", icon: Users },
  { path: "/sectors/retail/invoices", label: "الفواتير", icon: FileText },
  { path: "/sectors/retail/reports", label: "التقارير", icon: BarChart3 },
];

export default function RetailSector() {
  const [location] = useLocation();
  const renderContent = () => {
    if (location === "/sectors/retail/pos") return <POSCashier />;
    return <RetailDashboard />;
  };
  return (
    <SectorLayout sectorName="التجزئة والسوبرماركت" sectorColor="from-green-600 to-green-800" navItems={NAV_ITEMS} sectorIcon={ShoppingCart}>
      {renderContent()}
    </SectorLayout>
  );
}
