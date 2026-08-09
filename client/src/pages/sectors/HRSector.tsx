import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { Users, UserCheck, Calendar, DollarSign, TrendingUp, BookOpen, Award, UserPlus } from "lucide-react";
import HRDashboard from "@/pages/hr/HRDashboard";
import HREmployees from "@/pages/hr/Employees";

const NAV_ITEMS = [
  { path: "/sectors/hr", label: "نظرة عامة", icon: Users },
  { path: "/sectors/hr/employees", label: "الموظفون", icon: UserCheck },
  { path: "/sectors/hr/attendance", label: "الحضور والغياب", icon: Calendar },
  { path: "/sectors/hr/payroll", label: "الرواتب", icon: DollarSign },
  { path: "/sectors/hr/leaves", label: "الإجازات", icon: Calendar },
  { path: "/sectors/hr/performance", label: "الأداء", icon: TrendingUp },
  { path: "/sectors/hr/training", label: "التدريب", icon: BookOpen },
  { path: "/sectors/hr/recruitment", label: "التوظيف", icon: UserPlus },
];

export default function HRSector() {
  const [location] = useLocation();
  const renderContent = () => {
    if (location === "/sectors/hr/employees") return <HREmployees />;
    return <HRDashboard />;
  };
  return (
    <SectorLayout sectorName="الموارد البشرية" sectorColor="from-purple-600 to-purple-800" navItems={NAV_ITEMS} sectorIcon={Users}>
      {renderContent()}
    </SectorLayout>
  );
}
