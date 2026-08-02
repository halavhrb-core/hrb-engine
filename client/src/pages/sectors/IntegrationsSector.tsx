import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { Zap, Link, Settings, BarChart3 } from "lucide-react";
import IntegrationsDashboard from "@/pages/integrations/IntegrationsDashboard";
const NAV_ITEMS = [
  { path: "/sectors/integrations", label: "التكاملات", icon: Zap },
  { path: "/sectors/integrations/zatca", label: "ZATCA", icon: Link },
  { path: "/sectors/integrations/n8n", label: "n8n Automation", icon: Zap },
  { path: "/sectors/integrations/microsoft", label: "Microsoft", icon: Link },
  { path: "/sectors/integrations/settings", label: "الإعدادات", icon: Settings },
];
export default function IntegrationsSector() {
  return (
    <SectorLayout sectorName="التكاملات" sectorColor="from-teal-600 to-teal-800" navItems={NAV_ITEMS} sectorIcon={Zap}>
      <IntegrationsDashboard />
    </SectorLayout>
  );
}
