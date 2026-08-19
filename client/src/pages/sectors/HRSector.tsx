import SectorLayout from "@/components/SectorLayout";
import { Users, UserCheck, Calendar, DollarSign, TrendingUp, BookOpen, UserPlus } from "lucide-react";
import HRDashboard from "@/pages/hr/HRDashboard";

const NAV_ITEMS = [
  { path: "/sectors/hr", label: "نظرة عامة", icon: Users },
  { path: "/hr/employees", label: "الموظفون", icon: UserCheck },
  { path: "/hr/attendance", label: "الحضور والغياب", icon: Calendar },
  { path: "/hr/payroll", label: "الرواتب", icon: DollarSign },
  { path: "/hr/leaves", label: "الإجازات", icon: Calendar },
  { path: "/hr/performance", label: "الأداء", icon: TrendingUp },
  { path: "/hr/training", label: "التدريب", icon: BookOpen },
  { path: "/hr/recruitment", label: "التوظيف", icon: UserPlus },
] as const;

export default function HRSector() {
  return (
    <SectorLayout sectorName="الموارد البشرية" sectorColor="from-purple-600 to-purple-800" navItems={NAV_ITEMS} sectorIcon={Users}>
      <HRDashboard />
    </SectorLayout>
  );
}
