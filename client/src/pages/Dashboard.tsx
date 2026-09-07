/**
 * UI CONSOLIDATION — مركز القيادة الموحّد
 * =========================================
 * هذا الملف ناتج دمج (Consolidation) لا استبدال. المصادر:
 *
 *  1. البنية البصرية: `722b2999` من فرع integration/hrb-unified-production-candidate
 *     (327 سطراً — 23 مكوّناً بصرياً: شريط علوي لاصق، بطاقات KPI متدرّجة قابلة للنقر،
 *      AreaChart للإيرادات، PieChart لحالة الشحنات، SystemHealthBar، اختصارات القطاعات)
 *     كانت تملك أغنى تجربة بصرية لكن بمسار tRPC واحد فقط (dashboard.stats).
 *
 *  2. طبقة الحراسة والربط: `ad591c55` من فرع hrb-phase3-orchestration
 *     (241 سطراً — حراسة صلاحيات فعلية من modules.current، ثلاثة مسارات tRPC،
 *      حالات خطأ/عدم تصريح صريحة، ترجمة حالات الشحنات، شرائح الحزم المفعّلة)
 *     كانت أفقر بصرياً لكن أصحّ هندسياً.
 *
 * قواعد لم تُخالف في الدمج:
 *  - لا بيانات وهمية: كل رقم من استعلام حقيقي مقيّد بالمستأجر.
 *  - كل بطاقة محروسة بصلاحيتها من modules.current — لا تُعرض بطاقة بلا صلاحية.
 *  - التنقل عبر react-router-dom (المصدر الأصلي كان يستعمل wouter غير المتاح هنا).
 *  - كل مسار في اختصارات القطاعات مُتحقَّق من وجوده في جدول التوجيه.
 *  - حالات loading / error / empty صريحة، وفشل مغلق لا مفتوح.
 */
import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Brain,
  Building2,
  CheckCircle,
  ChevronLeft,
  DollarSign,
  FileText,
  Grid3X3,
  Loader2,
  MapPin,
  Package,
  PlugZap,
  RefreshCw,
  Shield,
  Truck,
  Users,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { trpc } from "@/lib/trpc";
import { InventoryValueCard } from "@/components/InventoryValueCard";

const numberFormatter = new Intl.NumberFormat("ar-SA");
const currencyFormatter = new Intl.NumberFormat("ar-SA", {
  style: "currency",
  currency: "SAR",
  maximumFractionDigits: 0,
});

/** ترجمة حالات الشحنة — مستردّة من نسخة فرعنا (ad591c55) */
function statusLabel(status: string | null) {
  const labels: Record<string, string> = {
    draft: "مسودة",
    pending_approval: "بانتظار الموافقة",
    approved: "معتمدة",
    assigned: "مسندة",
    in_transit: "في الطريق",
    delivered: "تم التسليم",
    pod_confirmed: "تم إثبات التسليم",
    invoiced: "مفوترة",
    closed: "مغلقة",
    cancelled: "ملغاة",
  };
  return status ? labels[status] ?? status : "—";
}

/**
 * اختصارات القطاعات — من النسخة الغنية، لكن كل مسار هنا مُتحقَّق من وجوده
 * في جدول التوجيه. المسارات التي كانت في الأصل (/sectors/logistics, /sectors/hr,
 * /sectors/retail, /sectors/projects, /sectors/crm) صُحِّحت إلى عناوينها الفعلية.
 * `permission` يحدّد الصلاحية اللازمة لعرض الاختصار — لا يُعرض بلا صلاحية.
 */
const SECTOR_SHORTCUTS: Array<{
  label: string;
  path: string;
  color: string;
  icon: React.ElementType;
  permission: string;
}> = [
  { label: "اللوجستيات", path: "/logistics/shipments", color: "from-blue-500 to-blue-700", icon: Truck, permission: "fleet" },
  { label: "المحاسبة", path: "/sectors/accounting", color: "from-amber-500 to-amber-700", icon: DollarSign, permission: "accounting" },
  { label: "الموارد البشرية", path: "/hr", color: "from-purple-500 to-purple-700", icon: Users, permission: "hr" },
  { label: "التجزئة", path: "/retail", color: "from-indigo-500 to-indigo-700", icon: Package, permission: "retail" },
  { label: "المخزون", path: "/sectors/inventory", color: "from-cyan-500 to-cyan-700", icon: Package, permission: "inventory" },
  { label: "المشاريع", path: "/projects", color: "from-orange-500 to-orange-700", icon: BarChart3, permission: "projects" },
  { label: "العملاء", path: "/crm", color: "from-rose-500 to-rose-700", icon: Users, permission: "crm" },
  { label: "الذكاء الاصطناعي", path: "/sectors/ai", color: "from-violet-500 to-violet-700", icon: Brain, permission: "ai" },
  { label: "التكاملات", path: "/integrations", color: "from-sky-500 to-indigo-700", icon: PlugZap, permission: "integrations" },
];

function KPICard({
  title,
  value,
  sub,
  icon: Icon,
  color,
  trend,
  trendValue,
  onClick,
}: {
  title: string;
  value: string | number;
  sub?: string;
  icon: React.ElementType;
  color: string;
  trend?: "up" | "down" | "neutral";
  trendValue?: string;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === "Enter" || e.key === " ") onClick(); } : undefined}
      className={`rounded-2xl border border-border bg-card p-5 transition-all duration-200 ${
        onClick ? "cursor-pointer hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-primary/40" : ""
      }`}
    >
      <div className="mb-3 flex items-start justify-between">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${color}`}>
          <Icon size={18} className="text-white" />
        </div>
        {trend && trendValue && (
          <div
            className={`flex items-center gap-1 text-xs font-medium ${
              trend === "up" ? "text-indigo-600" : trend === "down" ? "text-red-600" : "text-muted-foreground"
            }`}
          >
            {trend === "up" ? <ArrowUpRight size={12} /> : trend === "down" ? <ArrowDownRight size={12} /> : null}
            {trendValue}
          </div>
        )}
      </div>
      <p className="mb-1 text-2xl font-bold text-foreground">{value}</p>
      <p className="text-sm font-medium text-foreground/80">{title}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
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
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();

  // ——— طبقة الحراسة (من ad591c55): الصلاحيات مصدرها الخادم لا التخزين المحلي ———
  const modulesQuery = trpc.modules.current.useQuery(undefined, { staleTime: 60_000, retry: 1 });
  const moduleData = modulesQuery.data;
  const permissions = moduleData?.access.permissions ?? [];
  const hasPermission = (permission: string) => permissions.includes(permission);

  const canViewDashboard = hasPermission("dashboard");
  const canViewCrm = hasPermission("crm");
  const canViewAccounting = hasPermission("accounting");
  const canViewLocations = hasPermission("locations");
  const canViewFleet = hasPermission("fleet");
  const showLogistics =
    canViewDashboard && (moduleData?.enabledModules.includes("logistics") ?? false) && canViewFleet;

  // ——— ثلاثة مسارات حقيقية: kpis للأعداد، stats للتفصيل البصري، recentShipments للجدول ———
  const kpisQuery = trpc.dashboard.kpis.useQuery(undefined, { enabled: canViewDashboard, retry: 1 });
  const statsQuery = trpc.dashboard.stats.useQuery(undefined, {
    enabled: canViewDashboard,
    retry: 1,
    refetchInterval: 60_000,
  });
  const recentShipmentsQuery = trpc.dashboard.recentShipments.useQuery(undefined, {
    enabled: showLogistics,
    retry: 1,
  });

  const hasError =
    modulesQuery.isError ||
    (canViewDashboard && (kpisQuery.isError || statsQuery.isError)) ||
    (showLogistics && recentShipmentsQuery.isError);
  const isLoading =
    modulesQuery.isLoading ||
    (canViewDashboard && (kpisQuery.isLoading || statsQuery.isLoading)) ||
    (showLogistics && recentShipmentsQuery.isLoading);

  const kpis = kpisQuery.data;
  const stats = statsQuery.data as
    | {
        shipmentStats?: { total?: number; inTransit?: number; delivered?: number; pending?: number; cancelled?: number };
        vehicleStats?: { total?: number; active?: number; maintenance?: number };
        customerStats?: { total?: number };
        invoiceStats?: { overdueCount?: number; paidRevenue?: number };
        monthlyRevenue?: Array<{ month: string; revenue: number | string; count: number | string }>;
      }
    | undefined;

  const s = stats?.shipmentStats;
  const v = stats?.vehicleStats;
  const c = stats?.customerStats;
  const inv = stats?.invoiceStats;

  // مخطط الإيرادات — يُرسم فقط إذا وفّر الخادم سلسلة زمنية فعلية
  const chartData = useMemo(() => {
    if (!stats?.monthlyRevenue?.length) return [];
    return stats.monthlyRevenue.map((r) => ({
      month: r.month,
      revenue: Number(r.revenue) / 1000,
      count: Number(r.count),
    }));
  }, [stats]);

  // مخطط حالة الشحنات — يُبنى من الأعداد الحقيقية فقط، ويُخفى إن كانت كلها صفراً
  const shipmentPieData = useMemo(() => {
    if (!s) return [];
    return [
      { name: "قيد التنفيذ", value: s.inTransit ?? 0, color: "#3b82f6" },
      { name: "مكتملة", value: s.delivered ?? 0, color: "#22c55e" },
      { name: "معلقة", value: s.pending ?? 0, color: "#f59e0b" },
      { name: "ملغاة", value: s.cancelled ?? 0, color: "#ef4444" },
    ].filter((d) => d.value > 0);
  }, [s]);

  const operatingModules = moduleData
    ? moduleData.catalog.filter(
        (module) => module.kind !== "core" && moduleData.enabledModules.includes(module.id),
      )
    : [];

  const visibleShortcuts = SECTOR_SHORTCUTS.filter((sc) => hasPermission(sc.permission));

  const retry = () => {
    modulesQuery.refetch();
    if (canViewDashboard) {
      kpisQuery.refetch();
      statsQuery.refetch();
    }
    if (showLogistics) recentShipmentsQuery.refetch();
  };

  const refreshAll = () => retry();

  // ——— بوابة عدم التصريح (من ad591c55): لا تُعرض أرقام لمن لا يملك الصلاحية ———
  if (!modulesQuery.isLoading && !modulesQuery.isError && moduleData && !canViewDashboard) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-6" dir="rtl">
        <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <Shield className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" />
          <h1 className="text-lg font-bold text-foreground">غير مصرح بعرض مركز القيادة</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            لا يملك حسابك صلاحية لوحة التحكم، ولم تُطلب أي مؤشرات تشغيلية من الخادم.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <main className="mx-auto max-w-screen-2xl space-y-6 px-4 py-5 sm:px-6 sm:py-6">
        {/* بطاقة القيادة مستردّة من المكوّنات الحالية: اسم المستأجر وحزمه وصلاحياته من الخادم فقط. */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-[#062b72] via-[#0b4fc5] to-[#0068ff] p-5 text-white shadow-[0_18px_45px_rgba(0,82,255,0.20)] sm:p-7">
          <div className="pointer-events-none absolute -left-16 -top-24 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-28 right-1/3 h-52 w-52 rounded-full bg-cyan-300/15 blur-2xl" />
          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="mb-3 flex items-center gap-2 text-xs font-medium text-blue-100">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/20 bg-white/10">
                  <Zap size={14} />
                </span>
                مساحة العمل التشغيلية
              </div>
              <h1 className="truncate text-2xl font-black tracking-tight sm:text-3xl">
                {moduleData?.tenant.name || "HRB Engine"}
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">
                مركز القيادة الموحّد للمؤشرات الفعلية، العمليات والقرارات المحروسة بالصلاحيات.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => navigate("/hub")}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#073782] shadow-sm transition hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-white/70"
                >
                  <Grid3X3 size={16} />
                  القطاعات المفعّلة
                </button>
                {showLogistics && (
                  <button
                    type="button"
                    onClick={() => navigate("/live")}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/70"
                  >
                    <Activity size={16} />
                    العمليات الحيّة
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:min-w-72">
              <div className="rounded-2xl border border-white/15 bg-slate-950/15 p-3 backdrop-blur-sm">
                <p className="text-xs text-blue-100">الوحدات المفعّلة</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{moduleData?.enabledModules.length ?? "—"}</p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-slate-950/15 p-3 backdrop-blur-sm">
                <p className="text-xs text-blue-100">الصلاحيات النشطة</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{moduleData ? permissions.length : "—"}</p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={refreshAll}
            className="absolute left-3 top-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white transition hover:bg-white/20 focus:outline-none focus:ring-2 focus:ring-white/70"
            title="تحديث البيانات"
            aria-label="تحديث البيانات"
          >
            <RefreshCw size={16} className={isLoading ? "animate-spin" : ""} />
          </button>
        </section>
        {/* ——— حالة الخطأ الصريحة (من ad591c55) ——— */}
        {hasError && (
          <section className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center">
            <AlertCircle className="mx-auto mb-2 h-8 w-8 text-red-500" />
            <h3 className="font-bold text-red-800">تعذر تحميل البيانات التشغيلية</h3>
            <p className="mt-1 text-sm text-red-600">لم تُعرض أي أرقام بديلة أو بيانات وهمية.</p>
            <button
              type="button"
              onClick={retry}
              className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-800"
            >
              إعادة المحاولة
            </button>
          </section>
        )}

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : !hasError ? (
          <>
            {/* ——— مؤشرات الأداء: بطاقات متدرّجة قابلة للنقر، محروسة بالصلاحيات ——— */}
            <section>
              <h2 className="mb-4 text-lg font-bold text-foreground">مؤشرات الأداء الرئيسية</h2>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                {showLogistics && (
                  <KPICard
                    title="إجمالي الشحنات"
                    value={numberFormatter.format(kpis?.shipments ?? 0)}
                    sub={`${numberFormatter.format(s?.inTransit ?? 0)} قيد التنفيذ`}
                    icon={Package}
                    color="from-blue-500 to-blue-700"
                    trend={(kpis?.shipments ?? 0) > 0 ? "up" : "neutral"}
                    trendValue={(kpis?.shipments ?? 0) > 0 ? "نشط" : "لا بيانات"}
                    onClick={() => navigate("/logistics/shipments")}
                  />
                )}
                {showLogistics && (
                  <KPICard
                    title="المركبات"
                    value={`${numberFormatter.format(v?.active ?? 0)}/${numberFormatter.format(kpis?.vehicles ?? 0)}`}
                    sub={`${numberFormatter.format(v?.maintenance ?? 0)} في الصيانة`}
                    icon={Truck}
                    color="from-indigo-500 to-indigo-700"
                    trend="neutral"
                    trendValue={(kpis?.vehicles ?? 0) > 0 ? "مستقر" : "لا بيانات"}
                    onClick={() => navigate("/logistics/fleet")}
                  />
                )}
                {canViewCrm && (
                  <KPICard
                    title="العملاء المسجلون"
                    value={numberFormatter.format(kpis?.customers ?? c?.total ?? 0)}
                    sub="عميل نشط"
                    icon={Users}
                    color="from-purple-500 to-purple-700"
                    trend={(kpis?.customers ?? 0) > 0 ? "up" : "neutral"}
                    trendValue={(kpis?.customers ?? 0) > 0 ? "نشط" : "لا بيانات"}
                    onClick={() => navigate("/logistics/customers")}
                  />
                )}
                {canViewAccounting && (
                  <KPICard
                    title="الإيرادات المحصّلة"
                    value={currencyFormatter.format(Number(inv?.paidRevenue ?? 0))}
                    sub={`${numberFormatter.format(inv?.overdueCount ?? 0)} فاتورة متأخرة`}
                    icon={DollarSign}
                    color="from-amber-500 to-amber-700"
                    trend={(inv?.overdueCount ?? 0) > 0 ? "down" : "up"}
                    trendValue={(inv?.overdueCount ?? 0) > 0 ? `${inv?.overdueCount} متأخرة` : "منتظم"}
                    onClick={() => navigate("/sectors/accounting")}
                  />
                )}
                {canViewAccounting && (
                  <KPICard
                    title="إجمالي الفواتير المسجلة"
                    value={currencyFormatter.format(kpis?.invoicedTotal ?? 0)}
                    sub={`${numberFormatter.format(kpis?.invoices ?? 0)} فاتورة`}
                    icon={FileText}
                    color="from-indigo-500 to-indigo-700"
                    trend="neutral"
                    trendValue={(kpis?.invoices ?? 0) > 0 ? "مسجّل" : "لا بيانات"}
                    onClick={() => navigate("/accounting")}
                  />
                )}
                {showLogistics && (
                  <KPICard
                    title="الرحلات"
                    value={numberFormatter.format(kpis?.trips ?? 0)}
                    sub={`${numberFormatter.format(kpis?.drivers ?? 0)} سائق`}
                    icon={MapPin}
                    color="from-cyan-500 to-cyan-700"
                    trend="neutral"
                    trendValue={(kpis?.trips ?? 0) > 0 ? "نشط" : "لا بيانات"}
                    onClick={() => navigate("/logistics/trips")}
                  />
                )}
                {canViewLocations && (
                  <KPICard
                    title="المواقع والأصول"
                    value={numberFormatter.format(kpis?.locations ?? 0)}
                    sub="موقع مسجّل"
                    icon={Building2}
                    color="from-slate-500 to-slate-700"
                    trend="neutral"
                    trendValue={(kpis?.locations ?? 0) > 0 ? "مسجّل" : "لا بيانات"}
                    onClick={() => navigate("/locations")}
                  />
                )}
                {hasPermission("inventory") && <InventoryValueCard />}
              </div>
            </section>

            {/* ——— المخططات: الإيرادات + حالة الشحنات ——— */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="rounded-2xl border border-border bg-card p-5 lg:col-span-2">
                <div className="mb-4 flex items-center justify-between">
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
                        contentStyle={{
                          background: "hsl(var(--card))",
                          border: "1px solid hsl(var(--border))",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                        formatter={(value: number | string) => [`${value}K ر.س`, "الإيرادات"]}
                      />
                      <Area type="monotone" dataKey="revenue" stroke="#3b82f6" fill="url(#revGrad)" strokeWidth={2} />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-[200px] items-center justify-center text-sm text-muted-foreground">
                    <div className="text-center">
                      <BarChart3 size={32} className="mx-auto mb-2 opacity-30" />
                      <p>لا توجد بيانات إيرادات مسجّلة بعد</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-border bg-card p-5">
                <h3 className="mb-4 font-bold text-foreground">حالة الشحنات</h3>
                {shipmentPieData.length > 0 ? (
                  <>
                    <ResponsiveContainer width="100%" height={150}>
                      <PieChart>
                        <Pie data={shipmentPieData} cx="50%" cy="50%" innerRadius={40} outerRadius={65} dataKey="value">
                          {shipmentPieData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={{
                            background: "hsl(var(--card))",
                            border: "1px solid hsl(var(--border))",
                            borderRadius: "8px",
                            fontSize: "12px",
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="mt-2 space-y-1.5">
                      {shipmentPieData.map((d) => (
                        <div key={d.name} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <div className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
                            <span className="text-muted-foreground">{d.name}</span>
                          </div>
                          <span className="font-medium text-foreground">{numberFormatter.format(d.value)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="flex h-[150px] items-center justify-center text-sm text-muted-foreground">
                    <div className="text-center">
                      <Package size={28} className="mx-auto mb-2 opacity-30" />
                      <p>لا توجد شحنات مسجّلة بعد</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ——— صحة النظام + اختصارات القطاعات ——— */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="rounded-2xl border border-border bg-card p-5">
                <div className="mb-4 flex items-center gap-2">
                  <Activity size={16} className={hasError ? "text-red-500" : "text-indigo-600"} />
                  <h3 className="font-bold text-foreground">صحة النظام</h3>
                  <span
                    className={`mr-auto rounded-full px-2 py-0.5 text-xs ${
                      hasError ? "bg-red-500/10 text-red-600" : "bg-indigo-500/10 text-indigo-600"
                    }`}
                  >
                    {hasError ? "غير متصل" : "نشط"}
                  </span>
                </div>
                <div className="space-y-3">
                  <SystemHealthBar
                    label="قاعدة البيانات"
                    value={statsQuery.isSuccess ? 100 : 0}
                    color={statsQuery.isSuccess ? "bg-indigo-500" : "bg-red-500"}
                  />
                  <SystemHealthBar
                    label="الخادم"
                    value={modulesQuery.isSuccess ? 100 : 0}
                    color={modulesQuery.isSuccess ? "bg-indigo-500" : "bg-red-500"}
                  />
                  <SystemHealthBar
                    label="الوحدات المفعّلة"
                    value={moduleData ? Math.min(100, (moduleData.enabledModules.length / 14) * 100) : 0}
                    color="bg-blue-500"
                  />
                  <SystemHealthBar
                    label="الصلاحيات المحمّلة"
                    value={permissions.length > 0 ? 100 : 0}
                    color={permissions.length > 0 ? "bg-violet-500" : "bg-muted"}
                  />
                </div>
                <div className="mt-4 border-t border-border pt-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Shield size={12} className={hasError ? "text-red-500" : "text-indigo-600"} />
                    <span>
                      {hasError
                        ? "تعذر الوصول إلى بعض الخدمات"
                        : `${permissions.length} صلاحية نشطة على ${moduleData?.enabledModules.length ?? 0} وحدة`}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-card p-5 lg:col-span-2">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="font-bold text-foreground">الوصول السريع للقطاعات</h3>
                  <button
                    type="button"
                    onClick={() => navigate("/hub")}
                    className="flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    عرض الكل <ChevronLeft size={12} />
                  </button>
                </div>
                {visibleShortcuts.length > 0 ? (
                  <div className="grid grid-cols-4 gap-2">
                    {visibleShortcuts.map((sc) => {
                      const Icon = sc.icon;
                      return (
                        <button
                          type="button"
                          key={sc.path}
                          onClick={() => navigate(sc.path)}
                          className="group flex flex-col items-center gap-2 rounded-xl p-3 transition-colors hover:bg-secondary"
                        >
                          <div
                            className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${sc.color} transition-transform group-hover:scale-110`}
                          >
                            <Icon className="h-5 w-5 text-white" />
                          </div>
                          <span className="text-center text-xs leading-tight text-muted-foreground transition-colors group-hover:text-foreground">
                            {sc.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    لا توجد قطاعات متاحة ضمن صلاحيات الحساب الحالية.
                  </p>
                )}
              </div>
            </div>

            {/* ——— آخر الشحنات (من ad591c55) أو الحزم المفعّلة ——— */}
            {showLogistics ? (
              <section className="overflow-hidden rounded-2xl border border-border bg-card">
                <div className="flex items-center gap-2 border-b border-border p-4">
                  <Activity className="h-4 w-4 text-primary" />
                  <h3 className="font-bold text-foreground">آخر الشحنات</h3>
                  <button
                    type="button"
                    onClick={() => navigate("/logistics/shipments")}
                    className="mr-auto flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    عرض الكل <ChevronLeft size={12} />
                  </button>
                </div>
                {(recentShipmentsQuery.data ?? []).length === 0 ? (
                  <div className="px-4 py-12 text-center">
                    <Package size={28} className="mx-auto mb-2 text-muted-foreground/30" />
                    <p className="text-sm text-muted-foreground">لا توجد بيانات تشغيلية حتى الآن</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[620px] text-sm">
                      <thead className="bg-secondary/50">
                        <tr>
                          <th className="px-4 py-3 text-right font-medium text-muted-foreground">الرقم</th>
                          <th className="px-4 py-3 text-right font-medium text-muted-foreground">من</th>
                          <th className="px-4 py-3 text-right font-medium text-muted-foreground">إلى</th>
                          <th className="px-4 py-3 text-right font-medium text-muted-foreground">الحالة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(recentShipmentsQuery.data ?? []).slice(0, 5).map((shipment) => (
                          <tr key={shipment.id} className="border-t border-border transition-colors hover:bg-secondary/40">
                            <td className="px-4 py-3 font-mono text-xs">{shipment.trackingNumber}</td>
                            <td className="px-4 py-3">{shipment.origin || "—"}</td>
                            <td className="px-4 py-3">{shipment.destination || "—"}</td>
                            <td className="px-4 py-3 text-xs">{statusLabel(shipment.status)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : (
              <section className="rounded-2xl border border-border bg-card p-5">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-primary" />
                  <h3 className="font-bold text-foreground">الحزم التشغيلية المفعّلة</h3>
                </div>
                {operatingModules.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    لا توجد حزم قطاعية أو خدمية مفعّلة لهذه المؤسسة حتى الآن
                  </p>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {operatingModules.map((module) => (
                      <span
                        key={module.id}
                        className="rounded-full border border-primary/20 bg-primary/5 px-3 py-1.5 text-xs font-medium text-primary"
                      >
                        {module.labelAr}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* لا نعرض ادعاءً عن المهام بلا استعلام حقيقي؛ نوجّه إلى مركز المهام المصدرّي. */}
            <section className="rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600">
                    <Bell size={20} />
                  </div>
                  <div>
                    <h3 className="font-bold text-foreground">المهام والموافقات</h3>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      راجع المهام والموافقات من مركزها التشغيلي؛ لا تُعرض هنا أرقام أو حالات غير واردة من مصدر حي.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("/tasks")}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                >
                  فتح مركز المهام <ChevronLeft size={16} />
                </button>
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
