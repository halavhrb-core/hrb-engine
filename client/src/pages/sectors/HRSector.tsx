import SectorLayout from "@/components/SectorLayout";
import { Calendar, DollarSign, UserCheck, Users } from "lucide-react";
import HRDashboard from "@/pages/hr/HRDashboard";

/**
 * Keep the sector menu limited to workflows backed by the tenant-scoped HR router.
 * Unimplemented recruitment/performance/training screens remain addressable only
 * for backward compatibility; they are intentionally not advertised as ready.
 */
const NAV_ITEMS = [
  { path: "/sectors/hr", label: "نظرة عامة", icon: Users },
  { path: "/hr/employees", label: "الموظفون", icon: UserCheck },
  { path: "/hr/attendance", label: "الحضور والغياب", icon: Calendar },
  { path: "/hr/payroll", label: "الرواتب المسجلة", icon: DollarSign },
  { path: "/hr/leaves", label: "الإجازات", icon: Calendar },
] as const;

export default function HRSector() {
  return (
    <SectorLayout sectorName="الموارد البشرية" sectorColor="from-purple-600 to-purple-800" navItems={NAV_ITEMS} sectorIcon={Users}>
      <HRDashboard />
    </SectorLayout>
  );
}
