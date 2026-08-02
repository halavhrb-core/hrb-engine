import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { Building2, ClipboardList, Calendar, DollarSign, Shield, BarChart3 } from "lucide-react";
import ProjectsDashboard from "@/pages/projects/ProjectsDashboard";
const NAV_ITEMS = [
  { path: "/sectors/projects", label: "نظرة عامة", icon: Building2 },
  { path: "/sectors/projects/list", label: "المشاريع", icon: Building2 },
  { path: "/sectors/projects/boq", label: "جداول الكميات (BOQ)", icon: ClipboardList },
  { path: "/sectors/projects/schedule", label: "الجدول الزمني", icon: Calendar },
  { path: "/sectors/projects/claims", label: "المطالبات", icon: DollarSign },
  { path: "/sectors/projects/quality", label: "الجودة والسلامة", icon: Shield },
  { path: "/sectors/projects/reports", label: "التقارير", icon: BarChart3 },
];
export default function ProjectsSector() {
  return (
    <SectorLayout sectorName="المشاريع والمقاولات" sectorColor="from-orange-600 to-orange-800" navItems={NAV_ITEMS} sectorIcon={Building2}>
      <ProjectsDashboard />
    </SectorLayout>
  );
}
