import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import {
  Package, Truck, Users, DollarSign, TrendingUp, AlertCircle,
  CheckCircle, Clock, Bell, Grid3X3, Zap, ChevronLeft,
  Activity, Shield, Brain, ArrowUpRight, ArrowDownRight,
  LogOut, Settings, BarChart3, RefreshCw
} from "lucide-react";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, BarChart, Bar, PieChart, Pie, Cell
} from "recharts";
import { InventoryValueCard } from "@/components/InventoryValueCard";

const SECTOR_SHORTCUTS = [
  { label: "اللوجستيات", path: "/sectors/logistics", color: "from-blue-500 to-blue-700", icon: Truck },
  { label: "المحاسبة", path: "/sectors/accounting", color: "from-amber-500 to-amber-700", icon: DollarSign },
  { label: "الموارد البشرية", path: "/sectors/hr", color: "from-purple-500 to-purple-700", icon: Users },
  { label: "التجزئة", path: "/sectors/retail", color: "from-green-500 to-green-700", icon: Package },
  { label: "المخزون", path: "/sectors/inventory", color: "from-cyan-500 to-cyan-700", icon: Package },
  { label: "المشاريع", path: "/sectors/projects", color: "from-orange-500 to-orange-700", icon: BarChart3 },
  { label: "CRM", path: "/sectors/crm", color: "from-rose-500 to-rose-700", icon: Users },
  { label: "AI", path: "/sectors/ai", color: "from-violet-500 to-violet-700", icon: Brain },
];

function KPICard({
  title, value, sub, icon: Icon, color, trend, trendValue, onClick
}: {
  title: string; value: string | number; sub?: string;
  icon: React.ElementType; color: string; trend?: "up" | "down" | "neutral";
  trendValue?: string; onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`p-5 rounded-2xl border border-border bg-card transition-all duration-200 ${onClick ? "cursor-pointer hover:shadow-md hover:-translate-y-0.5" : ""}`}
    >
      <div className="flex items-start justify-between mb-3">
        <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${color} flex items-center justify-center shrink-0`}>
          <Icon size={18} className="text-white" />
        </div>
        {trend && trendValue && (
          <div className={`flex items-center gap-1 text-xs font-medium ${
            trend === "up" ? "text-green-500" : trend === "down" ? "text-red-500" : "text-muted-foreground"
          }`}>
            {trend === "up" ? <ArrowUpRight size={12} /> : trend === "down" ? <ArrowDownRight size={12} /> : null}
            {trendValue}
          </div>
        )}
      </div>
      <p className="text-2xl font-bold text-foreground mb-1">{value}</p>
      <p className="text-sm font-medium text-foreground/80">{title}</p>
      {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
    </div>
  );
}

function SystemHealthBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium text-foreground">{value}%</span>
      </div>
      <div className="h-1.5 bg-secondary rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

export default function Dashboard() {
  const [, navigate] = useLocation();
  const { data, isLoading, refetch } = trpc.dashboard.stats.useQuery(undefined, { refetchInterval: 60000 });

  const chartData = useMemo(() => {
    if (!data?.monthlyRevenue) return [];
    return (data.monthlyRevenue as any[]).map((r: any) => ({
      month: r.month,
      revenue: Number(r.revenue) / 1000,
      count: Number(r.count),
    }));
  }, [data]);

  const s = data?.shipmentStats as any;
  const v = data?.vehicleStats as any;
  const c = data?.customerStats as any;
  const inv = data?.invoiceStats as any;

  const shipmentPieData = s ? [
    { name: "قيد التنفيذ", value: s.inTransit || 0, color: "#3b82f6" },
    { name: "مكتملة", value: s.delivered || 0, color: "#22c55e" },
    { name: "معلقة", value: s.pending || 0, color: "#f59e0b" },
    { name: "ملغاة", value: s.cancelled || 0, color: "#ef4444" },
  ].filter(d => d.value > 0) : [];

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-background/95 backdrop-blur border-b border-border">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center">
              <Zap className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-bold text-sm text-foreground">HRB Engine</p>
              <p className="text-xs text-muted-foreground">مركز القيادة</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => refetch()}
              className="p-2 rounded-lg hover:bg-secondary transition-colors text-muted-foreground"
              title="تحديث البيانات"
            >
              <RefreshCw size={16} className={isLoading ? "animate-spin" : ""} />
            </button>
            <button
              onClick={() => navigate("/hub")}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-secondary hover:bg-secondary/80 text-sm font-medium transition-colors"
            >
              <Grid3X3 size={15} />
              <span className="hidden sm:inline">القطاعات</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* KPIs */}
        <div>
          <h2 className="text-lg font-bold text-foreground mb-4">مؤشرات الأداء الرئيسية</h2>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <KPICard
              title="إجمالي الشحنات"
              value={isLoading ? "—" : (s?.total || 0)}
              sub={`${s?.inTransit || 0} قيد التنفيذ`}
              icon={Package}
              color="from-blue-500 to-blue-700"
              trend={s?.total > 0 ? "up" : "neutral"}
              trendValue={s?.total > 0 ? "نشط" : "لا بيانات"}
              onClick={() => navigate("/sectors/logistics/shipments")}
            />
            <KPICard
              title="المركبات النشطة"
              value={isLoading ? "—" : `${v?.active || 0}/${v?.total || 0}`}
              sub={`${v?.maintenance || 0} في الصيانة`}
              icon={Truck}
              color="from-green-500 to-green-700"
              trend="neutral"
              trendValue="مستقر"
              onClick={() => navigate("/sectors/logistics/fleet")}
            />
            <KPICard
              title="العملاء المسجلون"
              value={isLoading ? "—" : (c?.total || 0)}
              sub="عميل نشط"
              icon={Users}
              color="from-purple-500 to-purple-700"
              trend={c?.total > 0 ? "up" : "neutral"}
              trendValue={c?.total > 0 ? "نشط" : "لا بيانات"}
              onClick={() => navigate("/sectors/logistics/customers")}
            />
            <KPICard
              title="الإيرادات المحصّلة"
              value={isLoading ? "—" : `${((Number(inv?.paidRevenue) || 0) / 1000).toFixed(0)}K ر.س`}
              sub={`${inv?.overdueCount || 0} فاتورة متأخرة`}
              icon={DollarSign}
              color="from-amber-500 to-amber-700"
              trend={inv?.overdueCount > 0 ? "down" : "up"}
              trendValue={inv?.overdueCount > 0 ? `${inv.overdueCount} متأخرة` : "جيد"}
              onClick={() => navigate("/sectors/accounting")}
            />
            <InventoryValueCard />
          </div>
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Revenue Chart */}
          <div className="lg:col-span-2 p-5 rounded-2xl border border-border bg-card">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-foreground">الإيرادات الشهرية</h3>
              <span className="text-xs text-muted-foreground">آخر 6 أشهر</span>
            </div>
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                  <Tooltip
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "8px", fontSize: "12px" }}
                    formatter={(v: any) => [`${v}K ر.س`, "الإيرادات"]}
                  />
                  <Area type="monotone" dataKey="revenue" stroke="#3b82f6" fill="url(#revGrad)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[200px] flex items-center justify-center text-muted-foreground text-sm">
                <div className="text-center">
                  <BarChart3 size={32} className="mx-auto mb-2 opacity-30" />
                  <p>لا توجد بيانات إيرادات بعد</p>
                </div>
              </div>
            )}
          </div>

          {/* Shipment Status Pie */}
          <div className="p-5 rounded-2xl border border-border bg-card">
            <h3 className="font-bold text-foreground mb-4">حالة الشحنات</h3>
            {shipmentPieData.length > 0 ? (
              <>
                <ResponsiveContainer width="100%" height={150}>
                  <PieChart>
                    <Pie data={shipmentPieData} cx="50%" cy="50%" innerRadius={40} outerRadius={65} dataKey="value">
                      {shipmentPieData.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "8px", fontSize: "12px" }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="space-y-1.5 mt-2">
                  {shipmentPieData.map((d) => (
                    <div key={d.name} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <div className="w-2.5 h-2.5 rounded-full" style={{ background: d.color }} />
                        <span className="text-muted-foreground">{d.name}</span>
                      </div>
                      <span className="font-medium text-foreground">{d.value}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="h-[150px] flex items-center justify-center text-muted-foreground text-sm">
                <div className="text-center">
                  <Package size={28} className="mx-auto mb-2 opacity-30" />
                  <p>لا توجد شحنات بعد</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Row: System Health + Sector Shortcuts */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* System Health */}
          <div className="p-5 rounded-2xl border border-border bg-card">
            <div className="flex items-center gap-2 mb-4">
              <Activity size={16} className={isLoading ? "text-muted-foreground" : "text-green-500"} />
              <h3 className="font-bold text-foreground">صحة النظام</h3>
              <span className={`mr-auto text-xs px-2 py-0.5 rounded-full ${isLoading ? "bg-muted text-muted-foreground" : "bg-green-500/10 text-green-500"}`}>
                {isLoading ? "جاري الفحص..." : data ? "نشط" : "غير متصل"}
              </span>
            </div>
            <div className="space-y-3">
              <SystemHealthBar label="قاعدة البيانات" value={data ? 100 : 0} color={data ? "bg-green-500" : "bg-red-500"} />
              <SystemHealthBar label="الخادم" value={100} color="bg-green-500" />
              <SystemHealthBar label="تكامل ZATCA" value={data ? 100 : 0} color={data ? "bg-amber-500" : "bg-muted"} />
              <SystemHealthBar label="AI Engine" value={data ? 100 : 0} color={data ? "bg-violet-500" : "bg-muted"} />
            </div>
            <div className="mt-4 pt-3 border-t border-border">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Shield size={12} className={data ? "text-green-500" : "text-red-500"} />
                <span>{data ? "جميع الخدمات تعمل بشكل طبيعي" : "قاعدة البيانات غير متصلة"}</span>
              </div>
            </div>
          </div>

          {/* Sector Shortcuts */}
          <div className="lg:col-span-2 p-5 rounded-2xl border border-border bg-card">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-foreground">الوصول السريع للقطاعات</h3>
              <button
                onClick={() => navigate("/hub")}
                className="text-xs text-primary hover:underline flex items-center gap-1"
              >
                عرض الكل <ChevronLeft size={12} />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {SECTOR_SHORTCUTS.map((s) => {
                const Icon = s.icon;
                return (
                  <button
                    key={s.path}
                    onClick={() => navigate(s.path)}
                    className="flex flex-col items-center gap-2 p-3 rounded-xl hover:bg-secondary transition-colors group"
                  >
                    <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${s.color} flex items-center justify-center group-hover:scale-110 transition-transform`}>
                      <Icon className="w-5 h-5 text-white" />
                    </div>
                    <span className="text-xs text-muted-foreground group-hover:text-foreground transition-colors text-center leading-tight">{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Pending Approvals / Tasks */}
        <div className="p-5 rounded-2xl border border-border bg-card">
          <div className="flex items-center gap-2 mb-4">
            <Bell size={16} className="text-amber-500" />
            <h3 className="font-bold text-foreground">المهام والموافقات المعلقة</h3>
          </div>
          <div className="flex items-center justify-center py-8 text-muted-foreground text-sm">
            <div className="text-center">
              <CheckCircle size={28} className="mx-auto mb-2 opacity-30" />
              <p>لا توجد مهام معلقة — كل شيء محدّث</p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
