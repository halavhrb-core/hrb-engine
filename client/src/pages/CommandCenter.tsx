import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  Building2,
  CheckCircle,
  FileText,
  Layers,
  Network,
  Package,
  PlugZap,
  RefreshCw,
  Shield,
  Sparkles,
} from "lucide-react";

const unifiedDestinations = [
  { label: "القطاعات", description: "كل قطاعات المنصة", icon: Building2, path: "/hub" },
  { label: "مساحة العمل", description: "العمل اليومي الموحد", icon: Layers, path: "/workspace" },
  { label: "المهام والموافقات", description: "الطلبات والقرارات", icon: CheckCircle, path: "/tasks" },
  { label: "تشغيل المتاجر", description: "الكاشير والمخزون والمشتريات", icon: Package, path: "/retail/operations" },
  { label: "المحاسبة", description: "القيود والفواتير والإقفال", icon: FileText, path: "/accounting" },
  { label: "المخزون", description: "الأصناف والأرصدة والحركات", icon: Layers, path: "/inventory" },
  { label: "مركز التكاملات", description: "طلبات الربط الحية", icon: PlugZap, path: "/integrations" },
  { label: "ربط مصدر العميل", description: "قراءة مقيدة من المصدر", icon: Network, path: "/owner/connect-source" },
  { label: "الأحداث التشغيلية", description: "نقطة البيع والكاميرات والحساسات", icon: Activity, path: "/owner/operational-events" },
  { label: "الموصلات", description: "عقود الربط الاختيارية", icon: PlugZap, path: "/owner/connector-catalog" },
  { label: "إعدادات المؤسسة", description: "الحساب والوحدات والصلاحيات", icon: Layers, path: "/settings" },
  { label: "غرفة الإدارة", description: "مؤشرات الإدارة التنفيذية", icon: Shield, path: "/admin/command-center" },
  { label: "مراقب المنصة", description: "الحالة والأدلة والعوائق", icon: Network, path: "/admin/platform-monitor" },
  { label: "جاهزية المنصة", description: "قرار الجاهزية المثبت", icon: Shield, path: "/admin/readiness-overview" },
  { label: "بوابة المالك", description: "القرارات والتنفيذ المحكوم", icon: Shield, path: "/admin/platform" },
  { label: "مدير المصادر", description: "المصادر والإصدارات والأدلة", icon: FileText, path: "/admin/source-manager" },
  { label: "وحدة الوكلاء", description: "الوكلاء المتخصصون", icon: Bot, path: "/admin/agent-console" },
  { label: "مزودو الذكاء", description: "السياسات والتكلفة والتشغيل", icon: Sparkles, path: "/settings/ai-providers" },
  { label: "جاهزية التدقيق", description: "المحاسبة وسلسلة الأدلة", icon: Shield, path: "/sectors/audit-readiness" },
  { label: "التقارير", description: "مخرجات كل القطاعات", icon: BarChart3, path: "/reports" },
  { label: "العمليات الحية", description: "المتابعة التشغيلية", icon: Activity, path: "/live" },
] as const;

const operationalServices = [
  {
    task: "المبيعات ونقطة البيع",
    method: "مسح الصنف، بناء السلة، اختيار طريقة الدفع ثم تثبيت الحركة.",
    result: "عملية بيع مسجلة ومرتبطة بحركة المخزون دون تكرار الخصم.",
    icon: Package,
    path: "/retail/pos",
  },
  {
    task: "المخزون والجرد",
    method: "تسجيل الإضافة والخصم ثم مطابقة الرصيد الفعلي مع الرصيد المسجل.",
    result: "رصيد موحد وفروقات جرد واضحة قابلة للمراجعة والتصحيح.",
    icon: Layers,
    path: "/inventory",
  },
  {
    task: "المحاسبة",
    method: "ربط المبيعات والمشتريات والمصروفات بالحركات المحاسبية القابلة للمراجعة.",
    result: "حسابات يومية منظمة يمكن تتبع أصل كل حركة فيها.",
    icon: FileText,
    path: "/accounting",
  },
  {
    task: "المشتريات والموردون",
    method: "طلب الشراء ثم الاستلام ومطابقة الكمية والفاتورة والتكلفة.",
    result: "توريد موثق وتقليل أخطاء الكمية والتكلفة وتكرار الدفع.",
    icon: Building2,
    path: "/warehouse/purchase-orders",
  },
  {
    task: "المراجعة والإقفال",
    method: "مطابقة المبيعات والصندوق والمخزون والفواتير قبل اعتماد اليوم.",
    result: "إقفال يومي بفروقات معلومة بدل ترحيل الخطأ إلى اليوم التالي.",
    icon: CheckCircle,
    path: "/sectors/audit-readiness",
  },
  {
    task: "الربط وتوحيد البيانات",
    method: "قراءة المصدر المعتمد بصلاحية محددة ثم توحيد السجلات داخل المسار الرسمي.",
    result: "مصدر حقيقة واحد دون قاعدة أو مسار عمل موازٍ.",
    icon: Network,
    path: "/integrations",
  },
  {
    task: "المفاتيح والصلاحيات",
    method: "إنشاء وربط وحفظ وتدوير الصلاحيات حسب الخدمة والحاجة الفعلية.",
    result: "وصول محدود وقابل للإلغاء والتتبع دون كشف القيم الحساسة للمستخدم.",
    icon: Shield,
    path: "/settings",
  },
  {
    task: "التقارير",
    method: "تجميع النتائج بعد المطابقة وإظهار الاستثناءات قبل عرض الملخص.",
    result: "تقرير مفهوم يساعد على اتخاذ القرار بدل عرض بيانات تقنية خام.",
    icon: BarChart3,
    path: "/reports",
  },
  {
    task: "المراقبة والتصحيح",
    method: "فحص حالة التشغيل والعوائق وإثبات النتيجة قبل اعتمادها.",
    result: "اكتشاف الخلل مبكرًا مع دليل واضح لما يعمل وما يحتاج إصلاحًا.",
    icon: Activity,
    path: "/admin/platform-monitor",
  },
] as const;

function MetricCard({
  label,
  value,
  detail,
  onClick,
}: {
  label: string;
  value: string | number;
  detail?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className="rounded-2xl border border-border bg-card p-4 text-right shadow-sm transition enabled:hover:-translate-y-0.5 enabled:hover:shadow-md disabled:cursor-default"
    >
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-extrabold text-foreground">{value}</p>
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </button>
  );
}

export default function CommandCenter() {
  const navigate = useNavigate();
  const statsQuery = trpc.dashboard.stats.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: false,
    refetchInterval: 30_000,
  });
  const shipmentStats = statsQuery.data?.shipmentStats;
  const vehicleStats = statsQuery.data?.vehicleStats;
  const customerStats = statsQuery.data?.customerStats;
  const invoiceStats = statsQuery.data?.invoiceStats;

  const refreshAll = () => {
    void statsQuery.refetch();
  };

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-screen-2xl items-center justify-between px-4 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate text-base font-extrabold text-foreground">مركز التشغيل الموحد</h1>
            <p className="text-xs text-muted-foreground">المبيعات والمخزون والمحاسبة والمراجعة والربط من مكان واحد</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={refreshAll}
              aria-label="تحديث المؤشرات"
              className="grid size-10 place-items-center rounded-xl border border-border bg-card text-muted-foreground hover:bg-secondary"
            >
              <RefreshCw size={17} className={statsQuery.isFetching ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              onClick={() => navigate("/workspace")}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground"
            >
              <Layers size={16} />
              <span className="hidden sm:inline">مساحة العمل</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-screen-2xl space-y-7 px-4 py-6 sm:px-6">
        <section className="overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 p-5 text-white shadow-xl md:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-emerald-300">تشغيل المنشأة من مصدر واحد</p>
              <h2 className="mt-2 text-2xl font-black">المهمة، طريقة التنفيذ، والنتيجة</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">
                تظهر لك وظيفة الخدمة وما تفعله وما النتيجة التي تحصل عليها. تفاصيل الأدوات الداخلية وأسماؤها تبقى خلف المنصة ولا تُعرض للمستخدم.
              </p>
            </div>
            <div className="rounded-2xl bg-emerald-400/10 px-4 py-3 text-xs font-bold text-emerald-200">
              لا بناء موازٍ · لا قاعدة ثانية · لا مصدر حقيقة بديل
            </div>
          </div>

          <div className="mt-6 grid gap-3 lg:grid-cols-2">
            {operationalServices.map(item => (
              <button
                type="button"
                key={item.task}
                onClick={() => navigate(item.path)}
                className="rounded-2xl border border-white/10 bg-white/5 p-4 text-right transition hover:bg-white/10"
              >
                <div className="flex items-start gap-3">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/10">
                    <item.icon className="h-5 w-5 text-emerald-300" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-black text-white">{item.task}</p>
                    <div className="mt-3 space-y-2 text-xs leading-5">
                      <p className="text-slate-300"><span className="font-bold text-slate-100">طريقة التنفيذ: </span>{item.method}</p>
                      <p className="text-emerald-200"><span className="font-bold">النتيجة: </span>{item.result}</p>
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <button onClick={() => navigate("/retail/pos")} className="rounded-xl bg-emerald-500/15 p-3 text-sm font-bold hover:bg-emerald-500/20">نقطة البيع</button>
            <button onClick={() => navigate("/retail/operations")} className="rounded-xl bg-white/10 p-3 text-sm font-bold hover:bg-white/15">تشغيل المتجر</button>
            <button onClick={() => navigate("/integrations")} className="rounded-xl bg-white/10 p-3 text-sm font-bold hover:bg-white/15">مركز الربط</button>
            <button onClick={() => navigate("/owner/connector-catalog")} className="rounded-xl bg-white/10 p-3 text-sm font-bold hover:bg-white/15">خيارات الموصلات</button>
            <button onClick={() => navigate("/sectors/audit-readiness")} className="rounded-xl bg-white/10 p-3 text-sm font-bold hover:bg-white/15">المراجعة اليومية</button>
            <button onClick={() => navigate("/reports")} className="rounded-xl bg-white/10 p-3 text-sm font-bold hover:bg-white/15">التقارير</button>
          </div>
        </section>

        {statsQuery.isLoading ? (
          <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">جاري تحميل المؤشرات التشغيلية...</div>
        ) : statsQuery.isError ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-bold">تعذر قراءة مؤشرات التشغيل</p>
                <p className="mt-1 text-sm">لم تُستبدل البيانات الفاشلة بأصفار.</p>
                <button type="button" onClick={() => navigate("/admin/platform-monitor")} className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-bold">مراقب المنصة</button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold"><Activity size={17} />العمليات</h2>
                <span className="text-xs text-muted-foreground">تحديث تلقائي كل 30 ثانية</span>
              </div>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <MetricCard label="المركبات النشطة" value={vehicleStats ? vehicleStats.active : "—"} detail={vehicleStats ? `${vehicleStats.total} إجمالي المركبات` : "الصلاحية غير متاحة"} onClick={vehicleStats ? () => navigate("/logistics/fleet") : undefined} />
                <MetricCard label="الشحنات" value={shipmentStats ? shipmentStats.total : "—"} detail={shipmentStats ? `${shipmentStats.inTransit} في الطريق · ${shipmentStats.delivered} مسلّمة` : "الصلاحية غير متاحة"} onClick={shipmentStats ? () => navigate("/logistics/shipments") : undefined} />
                <MetricCard label="العملاء" value={customerStats ? customerStats.total : "—"} detail={customerStats ? "سجلات المؤسسة الحالية" : "الصلاحية غير متاحة"} onClick={customerStats ? () => navigate("/crm") : undefined} />
                <MetricCard label="الفواتير المتأخرة" value={invoiceStats ? invoiceStats.overdueCount : "—"} detail={invoiceStats ? `${Number(invoiceStats.paidRevenue).toLocaleString("ar-SA")} ر.س محصّل` : "الصلاحية غير متاحة"} onClick={invoiceStats ? () => navigate("/accounting/invoices") : undefined} />
              </div>
            </section>
            <section className="grid gap-3 lg:grid-cols-3">
              <button type="button" onClick={() => navigate("/tasks")} className="rounded-2xl border border-border bg-card p-5 text-right transition hover:shadow-md"><CheckCircle className="mb-3 h-5 w-5 text-emerald-600" /><p className="font-bold">المهام والموافقات</p><p className="mt-1 text-xs leading-5 text-muted-foreground">مركز العمل والموافقات المحكومة.</p></button>
              <button type="button" onClick={() => navigate("/sectors/audit-readiness")} className="rounded-2xl border border-border bg-card p-5 text-right transition hover:shadow-md"><Shield className="mb-3 h-5 w-5 text-blue-600" /><p className="font-bold">جاهزية التدقيق</p><p className="mt-1 text-xs leading-5 text-muted-foreground">بوابات محاسبية وأدلة فعلية.</p></button>
              <button type="button" onClick={() => navigate("/admin/platform-monitor")} className="rounded-2xl border border-border bg-card p-5 text-right transition hover:shadow-md"><Network className="mb-3 h-5 w-5 text-amber-600" /><p className="font-bold">حالة المنصة</p><p className="mt-1 text-xs leading-5 text-muted-foreground">لا تعرض كلمة «سليم» دون قياس.</p></button>
            </section>
          </>
        )}

        <section id="unified-platform-entry">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">الموقع الموحّد — كل العمل من هنا</h2>
              <p className="mt-1 text-xs text-muted-foreground">مسار رسمي واحد؛ لا توجد منصة أو قاعدة أو رابط موازٍ.</p>
            </div>
            <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-bold text-muted-foreground">{unifiedDestinations.length} وجهة مربوطة</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {unifiedDestinations.map(item => (
              <button
                type="button"
                key={item.path}
                onClick={() => navigate(item.path)}
                className="rounded-xl border border-border bg-card p-3 text-right transition hover:-translate-y-0.5 hover:bg-secondary/50 hover:shadow-sm"
              >
                <item.icon size={18} className="mb-2 text-muted-foreground" />
                <p className="text-xs font-bold">{item.label}</p>
                <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{item.description}</p>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
