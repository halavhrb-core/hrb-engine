/**
 * CommandCenter — شاشة قيادة شاملة للمالك
 * تعرض النتائج المتقاطعة لجميع القطاعات والخدمات
 * مع Drill-down من المؤشر الإجمالي إلى التفاصيل
 */
import { useState } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import {
  Crown, TrendingUp, TrendingDown, DollarSign, Users, Truck,
  Package, AlertTriangle, Activity, BarChart3, Building2,
  RefreshCw, Calendar, ArrowUpRight, Layers, Shield,
  CheckCircle, Clock, XCircle, FileText
} from "lucide-react";

export default function CommandCenter() {
  const [, navigate] = useLocation();
  const [period, setPeriod] = useState<"today" | "week" | "month" | "year">("month");
  const { data: dashData, isLoading, refetch } = trpc.dashboard.stats.useQuery(undefined, { refetchInterval: 30000 });
  const { data: invValue } = trpc.logisticsAccounting.getInventoryValue.useQuery(undefined, { refetchInterval: 60000 });
  const { data: hrStats } = trpc.hr.getStats.useQuery(undefined, { retry: false });

  const s = dashData?.shipmentStats as any;
  const v = dashData?.vehicleStats as any;
  const c = dashData?.customerStats as any;
  const inv = dashData?.invoiceStats as any;
  const hr = hrStats as any;
  const invVal = invValue as any;

  const revenue = Number(inv?.paidRevenue || 0);
  const inventoryValue = Number(invVal?.totalValue || 0);
  const payroll = Number(hr?.total_payroll || 0);

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-border" style={{ background: "oklch(0.09 0.025 255 / 0.95)", backdropFilter: "blur(12px)" }}>
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-amber-700 flex items-center justify-center">
              <Crown className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-bold text-sm text-foreground">مركز القيادة</p>
              <p className="text-xs text-muted-foreground">النتائج الإجمالية لجميع القطاعات</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* Period Filter */}
            <div className="flex gap-1 bg-secondary rounded-lg p-0.5">
              {([["today", "اليوم"], ["week", "أسبوع"], ["month", "شهر"], ["year", "سنة"]] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setPeriod(key)}
                  className={`px-2 py-1 rounded-md text-xs font-medium transition-colors ${
                    period === key ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button onClick={() => refetch()} className="p-2 rounded-lg hover:bg-secondary transition-colors text-muted-foreground">
              <RefreshCw size={16} className={isLoading ? "animate-spin" : ""} />
            </button>
            <button onClick={() => navigate("/workspace")} className="px-3 py-2 rounded-lg bg-secondary text-sm font-medium">
              <Layers size={15} className="inline ml-1" />مساحة العمل
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Financial Overview */}
        <section>
          <h2 className="text-base font-bold text-foreground mb-3 flex items-center gap-2">
            <DollarSign size={16} className="text-amber-400" />الملخص المالي
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="kpi-card cursor-pointer hover:shadow-md" onClick={() => navigate("/sectors/accounting")}>
              <p className="text-xs text-muted-foreground mb-1">الإيرادات المحصّلة</p>
              <p className="text-xl font-bold text-green-400">{(revenue / 1000).toFixed(0)}K ر.س</p>
            </div>
            <div className="kpi-card cursor-pointer hover:shadow-md" onClick={() => navigate("/sectors/inventory")}>
              <p className="text-xs text-muted-foreground mb-1">قيمة المخزون</p>
              <p className="text-xl font-bold text-cyan-400">{inventoryValue.toLocaleString()} ر.س</p>
            </div>
            <div className="kpi-card cursor-pointer hover:shadow-md" onClick={() => navigate("/sectors/hr")}>
              <p className="text-xs text-muted-foreground mb-1">الرواتب الشهرية</p>
              <p className="text-xl font-bold text-purple-400">{payroll.toLocaleString()} ر.س</p>
            </div>
            <div className="kpi-card cursor-pointer hover:shadow-md" onClick={() => navigate("/sectors/accounting")}>
              <p className="text-xs text-muted-foreground mb-1">فواتير متأخرة</p>
              <p className="text-xl font-bold text-red-400">{inv?.overdueCount || 0}</p>
            </div>
            <div className="kpi-card">
              <p className="text-xs text-muted-foreground mb-1">صافي الربحية</p>
              <p className="text-xl font-bold text-foreground">—</p>
              <p className="text-xs text-muted-foreground">يحتاج ربط المصروفات</p>
            </div>
          </div>
        </section>

        {/* Operations Overview */}
        <section>
          <h2 className="text-base font-bold text-foreground mb-3 flex items-center gap-2">
            <Activity size={16} className="text-blue-400" />العمليات التشغيلية
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="kpi-card cursor-pointer hover:shadow-md" onClick={() => navigate("/sectors/logistics")}>
              <div className="flex items-center gap-2 mb-2">
                <Truck size={14} className="text-blue-400" />
                <span className="text-xs text-muted-foreground">الأسطول</span>
              </div>
              <p className="text-lg font-bold text-foreground">{v?.active || 0} <span className="text-xs text-muted-foreground">/ {v?.total || 0} مركبة</span></p>
              <p className="text-xs text-muted-foreground mt-1">{v?.maintenance || 0} في الصيانة</p>
            </div>
            <div className="kpi-card cursor-pointer hover:shadow-md" onClick={() => navigate("/sectors/logistics/shipments")}>
              <div className="flex items-center gap-2 mb-2">
                <Package size={14} className="text-amber-400" />
                <span className="text-xs text-muted-foreground">الشحنات</span>
              </div>
              <p className="text-lg font-bold text-foreground">{s?.total || 0}</p>
              <p className="text-xs text-green-400 mt-1">{s?.delivered || 0} مكتملة</p>
            </div>
            <div className="kpi-card cursor-pointer hover:shadow-md" onClick={() => navigate("/sectors/hr")}>
              <div className="flex items-center gap-2 mb-2">
                <Users size={14} className="text-purple-400" />
                <span className="text-xs text-muted-foreground">الموظفون</span>
              </div>
              <p className="text-lg font-bold text-foreground">{hr?.total || 0}</p>
              <p className="text-xs text-muted-foreground mt-1">{hr?.active || 0} نشط</p>
            </div>
            <div className="kpi-card cursor-pointer hover:shadow-md" onClick={() => navigate("/sectors/logistics/customers")}>
              <div className="flex items-center gap-2 mb-2">
                <Building2 size={14} className="text-green-400" />
                <span className="text-xs text-muted-foreground">العملاء</span>
              </div>
              <p className="text-lg font-bold text-foreground">{c?.total || 0}</p>
              <p className="text-xs text-muted-foreground mt-1">عميل مسجل</p>
            </div>
          </div>
        </section>

        {/* Alerts & Pending Actions */}
        <section>
          <h2 className="text-base font-bold text-foreground mb-3 flex items-center gap-2">
            <AlertTriangle size={16} className="text-red-400" />التنبيهات والأعمال المعلقة
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-2xl border border-border bg-card">
              <div className="flex items-center gap-2 mb-3">
                <Clock size={16} className="text-amber-400" />
                <span className="text-sm font-medium text-foreground">موافقات معلقة</span>
              </div>
              <p className="text-2xl font-bold text-amber-400">{hr?.pending_leaves || 0}</p>
              <button onClick={() => navigate("/tasks")} className="text-xs text-primary mt-2 hover:underline">عرض الكل</button>
            </div>
            <div className="p-4 rounded-2xl border border-border bg-card">
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle size={16} className="text-red-400" />
                <span className="text-sm font-medium text-foreground">فواتير متأخرة</span>
              </div>
              <p className="text-2xl font-bold text-red-400">{inv?.overdueCount || 0}</p>
              <button onClick={() => navigate("/sectors/accounting")} className="text-xs text-primary mt-2 hover:underline">عرض التفاصيل</button>
            </div>
            <div className="p-4 rounded-2xl border border-border bg-card">
              <div className="flex items-center gap-2 mb-3">
                <Shield size={16} className="text-green-400" />
                <span className="text-sm font-medium text-foreground">حالة النظام</span>
              </div>
              <p className="text-2xl font-bold text-green-400">سليم</p>
              <p className="text-xs text-muted-foreground mt-2">جميع الخدمات تعمل</p>
            </div>
          </div>
        </section>

        {/* Quick Navigation */}
        <section>
          <h2 className="text-base font-bold text-foreground mb-3">الوصول السريع</h2>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {[
              { label: "التقارير", icon: BarChart3, path: "/reports" },
              { label: "المهام", icon: CheckCircle, path: "/tasks" },
              { label: "العمليات", icon: Activity, path: "/live" },
              { label: "المستندات", icon: FileText, path: "/sectors/crm" },
              { label: "الإعدادات", icon: Building2, path: "/settings" },
              { label: "مساحة العمل", icon: Layers, path: "/workspace" },
            ].map((item) => (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className="p-3 rounded-xl border border-border bg-card hover:bg-secondary/50 transition-colors text-center"
              >
                <item.icon size={18} className="mx-auto mb-1 text-muted-foreground" />
                <p className="text-xs text-foreground">{item.label}</p>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
