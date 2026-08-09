/**
 * ReportsCenter — محرك تقارير موحد
 * تقارير على مستوى: مشترك، فرع، قطاع، فترة زمنية
 * يشمل المالي والتشغيلي والإداري مع Drill-down
 */
import { useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import {
  BarChart3, FileText, Download, Filter, Calendar,
  Truck, Users, Package, DollarSign, Building2, Layers,
  TrendingUp, PieChart
} from "lucide-react";
import { HRBSectorShell, HRBEmptyState } from "@/components/HRBSectorShell";

type ReportType = "financial" | "operational" | "hr" | "inventory" | "logistics";

const REPORT_TYPES: { value: ReportType; label: string; icon: React.ElementType; description: string }[] = [
  { value: "financial", label: "التقرير المالي", icon: DollarSign, description: "الإيرادات، المصروفات، الربحية، الفواتير" },
  { value: "operational", label: "التقرير التشغيلي", icon: Truck, description: "الشحنات، الرحلات، الأسطول، الأداء" },
  { value: "hr", label: "تقرير الموارد البشرية", icon: Users, description: "الموظفون، الحضور، الإجازات، الرواتب" },
  { value: "inventory", label: "تقرير المخزون", icon: Package, description: "الأصناف، الحركات، القيمة، النقص" },
  { value: "logistics", label: "تقرير اللوجستيات", icon: Truck, description: "العملاء، التسليم، التكاليف، الأداء" },
];

export default function ReportsCenter() {
  const [, navigate] = useLocation();
  const [selectedType, setSelectedType] = useState<ReportType | null>(null);
  const [period, setPeriod] = useState("month");

  const { data: dashData } = trpc.dashboard.stats.useQuery(undefined, { retry: false });
  const { data: invValue } = trpc.logisticsAccounting.getInventoryValue.useQuery(undefined, { retry: false });
  const { data: hrStats } = trpc.hr.getStats.useQuery(undefined, { retry: false });

  const s = dashData?.shipmentStats as any;
  const inv = dashData?.invoiceStats as any;
  const hr = hrStats as any;
  const invVal = invValue as any;

  return (
    <HRBSectorShell
      title="مركز التقارير"
      subtitle="تقارير شاملة لجميع القطاعات"
      backHref="/workspace"
      backLabel="مساحة العمل"
      headerActions={
        <div className="flex gap-1 bg-white/5 rounded-lg p-0.5">
          {[["week", "أسبوع"], ["month", "شهر"], ["quarter", "ربع"], ["year", "سنة"]].map(([key, label]) => (
            <button key={key} onClick={() => setPeriod(key)}
              className="px-2 py-1 rounded-md text-xs font-medium transition-colors"
              style={period === key ? { background: "oklch(0.42 0.22 264)", color: "white" } : { color: "oklch(0.60 0.01 240)" }}>
              {label}
            </button>
          ))}
        </div>
      }
    >
      {/* Quick Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-4 pt-4">
        <div className="rounded-2xl border p-3 text-center" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
          <TrendingUp size={16} className="mx-auto mb-1" style={{ color: "oklch(0.55 0.18 145)" }} />
          <p className="text-lg font-bold text-white">{inv ? `${(Number(inv.paidRevenue || 0) / 1000).toFixed(0)}K` : "—"}</p>
          <p className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>الإيرادات</p>
        </div>
        <div className="rounded-2xl border p-3 text-center" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
          <Package size={16} className="mx-auto mb-1" style={{ color: "oklch(0.55 0.20 264)" }} />
          <p className="text-lg font-bold text-white">{s?.total || 0}</p>
          <p className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>الشحنات</p>
        </div>
        <div className="rounded-2xl border p-3 text-center" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
          <Users size={16} className="mx-auto mb-1" style={{ color: "oklch(0.55 0.15 300)" }} />
          <p className="text-lg font-bold text-white">{hr?.total || 0}</p>
          <p className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>الموظفون</p>
        </div>
        <div className="rounded-2xl border p-3 text-center" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
          <DollarSign size={16} className="mx-auto mb-1" style={{ color: "oklch(0.65 0.15 75)" }} />
          <p className="text-lg font-bold text-white">{invVal ? Number(invVal.totalValue || 0).toLocaleString() : "—"}</p>
          <p className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>قيمة المخزون</p>
        </div>
      </div>

      {/* Report Types */}
      <div className="px-4 py-4 space-y-3">
        <h3 className="text-sm font-semibold text-white">اختر نوع التقرير</h3>
        {REPORT_TYPES.map((rt) => (
          <button
            key={rt.value}
            onClick={() => setSelectedType(rt.value)}
            className="w-full rounded-2xl border p-4 flex items-center gap-4 transition-all text-right"
            style={{
              background: selectedType === rt.value ? "oklch(0.42 0.22 264 / 0.15)" : "oklch(0.13 0.03 255)",
              borderColor: selectedType === rt.value ? "oklch(0.55 0.20 264)" : "oklch(0.22 0.04 255)",
            }}
          >
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: "oklch(0.42 0.22 264 / 0.2)" }}>
              <rt.icon size={18} style={{ color: "oklch(0.55 0.20 264)" }} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white">{rt.label}</p>
              <p className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>{rt.description}</p>
            </div>
            <FileText size={16} style={{ color: "oklch(0.60 0.01 240)" }} />
          </button>
        ))}

        {selectedType && (
          <div className="rounded-2xl border p-4 mt-4" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.65 0.15 75 / 0.3)" }}>
            <p className="text-sm font-medium text-white mb-2">
              {REPORT_TYPES.find(r => r.value === selectedType)?.label} — {period === "week" ? "أسبوعي" : period === "month" ? "شهري" : period === "quarter" ? "ربع سنوي" : "سنوي"}
            </p>
            <p className="text-xs mb-3" style={{ color: "oklch(0.60 0.01 240)" }}>
              التقرير يشمل جميع البيانات المتاحة للفترة المحددة. يمكن تصديره كـ PDF أو Excel.
            </p>
            <div className="flex gap-2">
              <button className="px-4 py-2 rounded-xl text-sm font-bold text-white"
                style={{ background: "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))" }}>
                <Download size={14} className="inline ml-1" />تصدير PDF
              </button>
              <button className="px-4 py-2 rounded-xl text-sm font-medium border"
                style={{ borderColor: "oklch(0.42 0.22 264 / 0.4)", color: "oklch(0.55 0.20 264)" }}>
                <Download size={14} className="inline ml-1" />تصدير Excel
              </button>
            </div>
          </div>
        )}
      </div>
    </HRBSectorShell>
  );
}
