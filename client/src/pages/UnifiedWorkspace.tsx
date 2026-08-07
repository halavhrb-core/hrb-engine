/**
 * UnifiedWorkspace — الشاشة الموحدة للمشترك
 * تجمع نتائج جميع القطاعات والفروع والخدمات في واجهة واحدة
 * مع إمكانية الدخول للتفاصيل المتخصصة عند الحاجة
 */
import { useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import {
  LayoutDashboard, Truck, Users, BarChart3, Package, ShoppingCart,
  Building2, Camera, Brain, Wrench, FileText, Bell, CheckSquare,
  TrendingUp, TrendingDown, DollarSign, AlertTriangle, Activity,
  ChevronLeft, Settings, RefreshCw, Filter, Calendar,
  Briefcase, MapPin, Layers
} from "lucide-react";

// ─── Types ───
interface SectorSummary {
  id: string;
  label: string;
  icon: React.ElementType;
  color: string;
  path: string;
  kpis: { label: string; value: string | number; trend?: "up" | "down" }[];
}

// ─── Sector KPI Definitions ───
const SECTOR_SUMMARIES: SectorSummary[] = [
  {
    id: "logistics", label: "اللوجستيات", icon: Truck,
    color: "from-blue-500 to-blue-700", path: "/sectors/logistics",
    kpis: [
      { label: "الشحنات النشطة", value: "—" },
      { label: "المركبات", value: "—" },
      { label: "الرحلات اليوم", value: "—" },
    ],
  },
  {
    id: "accounting", label: "المحاسبة", icon: BarChart3,
    color: "from-amber-500 to-amber-700", path: "/sectors/accounting",
    kpis: [
      { label: "الإيرادات", value: "—" },
      { label: "المصروفات", value: "—" },
      { label: "الفواتير المعلقة", value: "—" },
    ],
  },
  {
    id: "hr", label: "الموارد البشرية", icon: Users,
    color: "from-purple-500 to-purple-700", path: "/sectors/hr",
    kpis: [
      { label: "الموظفون", value: "—" },
      { label: "الإجازات المعلقة", value: "—" },
      { label: "الرواتب الشهرية", value: "—" },
    ],
  },
  {
    id: "inventory", label: "المخزون", icon: Package,
    color: "from-cyan-500 to-cyan-700", path: "/sectors/inventory",
    kpis: [
      { label: "قيمة المخزون", value: "—" },
      { label: "الأصناف", value: "—" },
      { label: "تنبيهات النقص", value: "—" },
    ],
  },
  {
    id: "retail", label: "التجزئة", icon: ShoppingCart,
    color: "from-green-500 to-green-700", path: "/sectors/retail",
    kpis: [
      { label: "المبيعات اليوم", value: "—" },
      { label: "المنتجات", value: "—" },
      { label: "العملاء", value: "—" },
    ],
  },
  {
    id: "projects", label: "المشاريع", icon: Building2,
    color: "from-orange-500 to-orange-700", path: "/sectors/projects",
    kpis: [
      { label: "المشاريع النشطة", value: "—" },
      { label: "المهام المفتوحة", value: "—" },
      { label: "نسبة الإنجاز", value: "—" },
    ],
  },
  {
    id: "monitoring", label: "المراقبة", icon: Camera,
    color: "from-slate-500 to-slate-700", path: "/sectors/monitoring",
    kpis: [
      { label: "الأجهزة المتصلة", value: "—" },
      { label: "التنبيهات", value: "—" },
      { label: "الحساسات", value: "—" },
    ],
  },
  {
    id: "maintenance", label: "الصيانة", icon: Wrench,
    color: "from-red-500 to-red-700", path: "/sectors/maintenance",
    kpis: [
      { label: "أوامر العمل", value: "—" },
      { label: "الأصول", value: "—" },
      { label: "الصيانة الوقائية", value: "—" },
    ],
  },
];

export default function UnifiedWorkspace() {
  const [, navigate] = useLocation();
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const { data: dashData, isLoading, refetch } = trpc.dashboard.stats.useQuery(undefined, { refetchInterval: 30000 });
  const { data: invValue } = trpc.logisticsAccounting.getInventoryValue.useQuery(undefined, { refetchInterval: 60000 });
  const { data: hrStats } = trpc.hr.getStats.useQuery(undefined, { retry: false });

  // Hydrate KPIs from real data
  const s = dashData?.shipmentStats as any;
  const v = dashData?.vehicleStats as any;
  const inv = dashData?.invoiceStats as any;
  const hr = hrStats as any;
  const invVal = invValue as any;

  const hydratedSectors = SECTOR_SUMMARIES.map((sec) => {
    const copy = { ...sec, kpis: [...sec.kpis] };
    if (sec.id === "logistics" && s) {
      copy.kpis = [
        { label: "الشحنات النشطة", value: s.inTransit || 0, trend: "up" as const },
        { label: "المركبات", value: `${v?.active || 0}/${v?.total || 0}` },
        { label: "الرحلات اليوم", value: s.total || 0 },
      ];
    }
    if (sec.id === "accounting" && inv) {
      copy.kpis = [
        { label: "الإيرادات", value: `${(Number(inv.paidRevenue || 0) / 1000).toFixed(0)}K` },
        { label: "المصروفات", value: "—" },
        { label: "فواتير متأخرة", value: inv.overdueCount || 0, trend: inv.overdueCount > 0 ? "down" as const : undefined },
      ];
    }
    if (sec.id === "hr" && hr) {
      copy.kpis = [
        { label: "الموظفون", value: hr.total || 0 },
        { label: "إجازات معلقة", value: hr.pending_leaves || 0 },
        { label: "الرواتب", value: `${Number(hr.total_payroll || 0).toLocaleString()} ر.س` },
      ];
    }
    if (sec.id === "inventory" && invVal) {
      copy.kpis = [
        { label: "قيمة المخزون", value: `${Number(invVal.totalValue || 0).toLocaleString()} ر.س` },
        { label: "الأصناف", value: invVal.uniqueParts || 0 },
        { label: "الوحدات", value: invVal.totalItems || 0 },
      ];
    }
    return copy;
  });

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-background/95 backdrop-blur border-b border-border">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-bold text-sm text-foreground">مساحة العمل الموحدة</p>
              <p className="text-xs text-muted-foreground">جميع القطاعات والفروع</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => refetch()} className="p-2 rounded-lg hover:bg-secondary transition-colors text-muted-foreground">
              <RefreshCw size={16} className={isLoading ? "animate-spin" : ""} />
            </button>
            <button onClick={() => navigate("/hub")} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-secondary hover:bg-secondary/80 text-sm font-medium transition-colors">
              <LayoutDashboard size={15} />
              <span className="hidden sm:inline">القطاعات</span>
            </button>
            <button onClick={() => navigate("/command")} className="flex items-center gap-2 px-3 py-2 rounded-lg btn-royal text-sm font-medium">
              <Activity size={15} />
              <span className="hidden sm:inline">مركز القيادة</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Quick Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="kpi-card">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp size={14} className="text-green-400" />
              <span className="text-xs text-muted-foreground">الإيرادات الإجمالية</span>
            </div>
            <p className="text-xl font-bold text-foreground">
              {inv ? `${(Number(inv.paidRevenue || 0) / 1000).toFixed(0)}K ر.س` : "—"}
            </p>
          </div>
          <div className="kpi-card">
            <div className="flex items-center gap-2 mb-2">
              <Package size={14} className="text-cyan-400" />
              <span className="text-xs text-muted-foreground">قيمة المخزون</span>
            </div>
            <p className="text-xl font-bold text-foreground">
              {invVal ? `${Number(invVal.totalValue || 0).toLocaleString()} ر.س` : "—"}
            </p>
          </div>
          <div className="kpi-card">
            <div className="flex items-center gap-2 mb-2">
              <Users size={14} className="text-purple-400" />
              <span className="text-xs text-muted-foreground">الموظفون</span>
            </div>
            <p className="text-xl font-bold text-foreground">{hr?.total || "—"}</p>
          </div>
          <div className="kpi-card">
            <div className="flex items-center gap-2 mb-2">
              <Truck size={14} className="text-blue-400" />
              <span className="text-xs text-muted-foreground">الشحنات النشطة</span>
            </div>
            <p className="text-xl font-bold text-foreground">{s?.inTransit || "—"}</p>
          </div>
        </div>

        {/* Sector Cards Grid */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-foreground">القطاعات والخدمات</h2>
            <div className="flex gap-1">
              {["all", "active", "alerts"].map((f) => (
                <button
                  key={f}
                  onClick={() => setActiveFilter(f)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                    activeFilter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  {f === "all" ? "الكل" : f === "active" ? "نشط" : "تنبيهات"}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {hydratedSectors.map((sector) => (
              <div
                key={sector.id}
                onClick={() => navigate(sector.path)}
                className="p-4 rounded-2xl border border-border bg-card hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${sector.color} flex items-center justify-center`}>
                    <sector.icon size={18} className="text-white" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm text-foreground">{sector.label}</p>
                    <p className="text-xs text-muted-foreground">اضغط للتفاصيل</p>
                  </div>
                </div>
                <div className="space-y-2">
                  {sector.kpis.map((kpi, i) => (
                    <div key={i} className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">{kpi.label}</span>
                      <span className={`font-semibold ${
                        kpi.trend === "up" ? "text-green-400" : kpi.trend === "down" ? "text-red-400" : "text-foreground"
                      }`}>
                        {kpi.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button onClick={() => navigate("/tasks")} className="p-4 rounded-2xl border border-border bg-card hover:bg-secondary/50 transition-colors text-center">
            <CheckSquare size={20} className="mx-auto mb-2 text-primary" />
            <p className="text-xs font-medium text-foreground">المهام والموافقات</p>
          </button>
          <button onClick={() => navigate("/live")} className="p-4 rounded-2xl border border-border bg-card hover:bg-secondary/50 transition-colors text-center">
            <Activity size={20} className="mx-auto mb-2 text-green-400" />
            <p className="text-xs font-medium text-foreground">العمليات اللحظية</p>
          </button>
          <button onClick={() => navigate("/reports")} className="p-4 rounded-2xl border border-border bg-card hover:bg-secondary/50 transition-colors text-center">
            <BarChart3 size={20} className="mx-auto mb-2 text-amber-400" />
            <p className="text-xs font-medium text-foreground">التقارير</p>
          </button>
          <button onClick={() => navigate("/settings")} className="p-4 rounded-2xl border border-border bg-card hover:bg-secondary/50 transition-colors text-center">
            <Settings size={20} className="mx-auto mb-2 text-muted-foreground" />
            <p className="text-xs font-medium text-foreground">الإعدادات</p>
          </button>
        </div>
      </main>
    </div>
  );
}
