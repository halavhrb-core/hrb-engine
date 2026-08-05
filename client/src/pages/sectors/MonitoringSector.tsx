import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { Camera, Cpu, Package, BarChart3, Bot } from "lucide-react";
import MonitoringCenter from "@/pages/monitoring/MonitoringCenter";
import PlatformMonitorPage from "@/pages/PlatformMonitorPage";
const NAV_ITEMS = [
  { path: "/sectors/monitoring", label: "مركز المراقبة", icon: Camera },
  { path: "/sectors/monitoring/platform", label: "مراقب HRB", icon: Bot },
  { path: "/sectors/monitoring/cameras", label: "الكاميرات", icon: Camera },
  { path: "/sectors/monitoring/sensors", label: "الحساسات", icon: Cpu },
  { path: "/sectors/monitoring/goods", label: "مراقبة البضائع", icon: Package },
  { path: "/sectors/monitoring/reports", label: "التقارير", icon: BarChart3 },
];
export default function MonitoringSector() {
  const [location] = useLocation();
  const content = location === "/sectors/monitoring/platform" ? <PlatformMonitorPage /> : <MonitoringCenter />;
  return (
    <SectorLayout sectorName="المراقبة والأمن" sectorColor="from-slate-600 to-slate-800" navItems={NAV_ITEMS} sectorIcon={Camera}>
      {content}
    </SectorLayout>
  );
}
