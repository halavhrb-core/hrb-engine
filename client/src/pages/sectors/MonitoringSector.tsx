import SectorLayout from "@/components/SectorLayout";
import { Camera, Cpu, Package } from "lucide-react";
import MonitoringCenter from "@/pages/monitoring/MonitoringCenter";

const NAV_ITEMS = [
  { path: "/sectors/monitoring", label: "مركز المراقبة", icon: Camera },
  { path: "/monitoring/cameras", label: "الكاميرات", icon: Camera },
  { path: "/monitoring/sensors", label: "الحساسات", icon: Cpu },
  { path: "/monitoring/goods", label: "مراقبة البضائع", icon: Package },
] as const;

export default function MonitoringSector() {
  return (
    <SectorLayout sectorName="المراقبة والأمن" sectorColor="from-slate-600 to-slate-800" navItems={NAV_ITEMS} sectorIcon={Camera}>
      <MonitoringCenter />
    </SectorLayout>
  );
}
