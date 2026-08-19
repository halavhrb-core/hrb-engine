import SectorLayout from "@/components/SectorLayout";
import { FileText, Users, MessageSquare, DollarSign } from "lucide-react";
import CRMDashboard from "@/pages/crm/CRMDashboard";

const NAV_ITEMS = [
  { path: "/sectors/crm", label: "نظرة عامة", icon: Users },
  { path: "/crm/quotations", label: "عروض الأسعار", icon: DollarSign },
  { path: "/crm/contracts", label: "العقود", icon: FileText },
  { path: "/crm/complaints", label: "الشكاوى", icon: MessageSquare },
] as const;

export default function CRMSector() {
  return (
    <SectorLayout sectorName="إدارة العلاقات" sectorColor="from-rose-600 to-rose-800" navItems={NAV_ITEMS} sectorIcon={Users}>
      <CRMDashboard />
    </SectorLayout>
  );
}
