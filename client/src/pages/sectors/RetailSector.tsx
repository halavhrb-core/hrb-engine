import SectorLayout from "@/components/SectorLayout";
import { ShoppingCart, Package, Users, BarChart3 } from "lucide-react";
import RetailDashboard from "@/pages/retail/RetailDashboard";

const NAV_ITEMS = [
  { path: "/sectors/retail", label: "نظرة عامة", icon: ShoppingCart },
  { path: "/retail/pos", label: "نقطة البيع (POS)", icon: ShoppingCart },
  { path: "/retail/products", label: "المنتجات", icon: Package },
  { path: "/retail/customers", label: "العملاء", icon: Users },
  { path: "/retail/reports", label: "التقارير", icon: BarChart3 },
] as const;

export default function RetailSector() {
  return (
    <SectorLayout sectorName="التجزئة والسوبرماركت" sectorColor="from-green-600 to-green-800" navItems={NAV_ITEMS} sectorIcon={ShoppingCart}>
      <RetailDashboard />
    </SectorLayout>
  );
}
