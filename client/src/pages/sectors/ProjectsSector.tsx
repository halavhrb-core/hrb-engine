import SectorLayout from "@/components/SectorLayout";
import { Building2, ClipboardList, Calendar, DollarSign, Shield, FileText } from "lucide-react";
import ProjectsDashboard from "@/pages/projects/ProjectsDashboard";

const NAV_ITEMS = [
  { path: "/sectors/projects", label: "نظرة عامة", icon: Building2 },
  { path: "/projects/list", label: "المشاريع", icon: Building2 },
  { path: "/projects/contracts", label: "العقود", icon: FileText },
  { path: "/projects/boq", label: "جداول الكميات (BOQ)", icon: ClipboardList },
  { path: "/projects/schedule", label: "الجدول الزمني", icon: Calendar },
  { path: "/projects/progress-claims", label: "المستخلصات", icon: DollarSign },
  { path: "/projects/quality-safety", label: "الجودة والسلامة", icon: Shield },
] as const;

export default function ProjectsSector() {
  return (
    <SectorLayout sectorName="المشاريع والمقاولات" sectorColor="from-orange-600 to-orange-800" navItems={NAV_ITEMS} sectorIcon={Building2}>
      <ProjectsDashboard />
    </SectorLayout>
  );
}
