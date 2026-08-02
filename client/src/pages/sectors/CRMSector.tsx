import { useLocation } from "wouter";
import SectorLayout from "@/components/SectorLayout";
import { FileText, Users, MessageSquare, DollarSign, BarChart3 } from "lucide-react";
import CRMDashboard from "@/pages/crm/CRMDashboard";
const NAV_ITEMS = [
  { path: "/sectors/crm", label: "نظرة عامة", icon: Users },
  { path: "/sectors/crm/clients", label: "العملاء", icon: Users },
  { path: "/sectors/crm/quotations", label: "عروض الأسعار", icon: DollarSign },
  { path: "/sectors/crm/contracts", label: "العقود", icon: FileText },
  { path: "/sectors/crm/complaints", label: "الشكاوى", icon: MessageSquare },
  { path: "/sectors/crm/reports", label: "التقارير", icon: BarChart3 },
];
export default function CRMSector() {
  return (
    <SectorLayout sectorName="إدارة العلاقات" sectorColor="from-rose-600 to-rose-800" navItems={NAV_ITEMS} sectorIcon={Users}>
      <CRMDashboard />
    </SectorLayout>
  );
}
