import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle,
  FileText,
  Layers,
  Package,
  RefreshCw,
  Shield,
  Truck,
} from "lucide-react";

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

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-screen-2xl items-center justify-between px-4 sm:px-6">
          <div className="min-w-0">
            <h1 className="truncate text-base font-extrabold text-foreground">مركز القيادة السيادي</h1>
            <p className="text-xs text-muted-foreground">مؤشرات تشغيلية من الإجراءات المحكومة فقط</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => statsQuery.refetch()}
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

      <main className="mx-auto max-w-screen-2xl space-y-6 px-4 py-6 sm:px-6">
        {statsQuery.isLoading ? (
          <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">جاري تحميل المؤشرات...</div>
        ) : statsQuery.isError ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-bold">تعذر قراءة مؤشرات مركز القيادة</p>
                <p className="mt-1 text-sm">لم تُستبدل البيانات الفاشلة بأصفار. أعد المحاولة أو افتح مراقب المنصة.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => statsQuery.refetch()} className="rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-white">إعادة المحاولة</button>
                  <button type="button" onClick={() => navigate("/admin/platform-monitor")} className="rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-bold">مراقب المنصة</button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-foreground"><Activity size={17} />العمليات</h2>
                <span className="text-xs text-muted-foreground">تحديث تلقائي كل 30 ثانية</span>
              </div>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <MetricCard
                  label="المركبات النشطة"
                  value={vehicleStats ? vehicleStats.active : "—"}
                  detail={vehicleStats ? `${vehicleStats.total} إجمالي المركبات` : "الصلاحية غير متاحة"}
                  onClick={vehicleStats ? () => navigate("/logistics/fleet") : undefined}
                />
                <MetricCard
                  label="الشحنات"
                  value={shipmentStats ? shipmentStats.total : "—"}
                  detail={shipmentStats ? `${shipmentStats.inTransit} في الطريق · ${shipmentStats.delivered} مسلّمة` : "الصلاحية غير متاحة"}
                  onClick={shipmentStats ? () => navigate("/logistics/shipments") : undefined}
                />
                <MetricCard
                  label="العملاء"
                  value={customerStats ? customerStats.total : "—"}
                  detail={customerStats ? "سجلات المؤسسة الحالية" : "الصلاحية غير متاحة"}
                  onClick={customerStats ? () => navigate("/crm") : undefined}
                />
                <MetricCard
                  label="الفواتير المتأخرة"
                  value={invoiceStats ? invoiceStats.overdueCount : "—"}
                  detail={invoiceStats ? `${Number(invoiceStats.paidRevenue).toLocaleString("ar-SA")} ر.س محصّل` : "الصلاحية غير متاحة"}
                  onClick={invoiceStats ? () => navigate("/accounting/invoices") : undefined}
                />
              </div>
            </section>

            <section className="grid gap-3 lg:grid-cols-3">
              <button type="button" onClick={() => navigate("/tasks")} className="rounded-2xl border border-border bg-card p-5 text-right transition hover:shadow-md">
                <CheckCircle className="mb-3 h-5 w-5 text-emerald-600" />
                <p className="font-bold text-foreground">المهام والموافقات</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">افتح مركز المهام بدل عرض عدد غير موثّق في هذه الشاشة.</p>
              </button>
              <button type="button" onClick={() => navigate("/sectors/audit-readiness")} className="rounded-2xl border border-border bg-card p-5 text-right transition hover:shadow-md">
                <Shield className="mb-3 h-5 w-5 text-blue-600" />
                <p className="font-bold text-foreground">جاهزية التدقيق</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">بوابات محاسبية مع أرقامها وموانعها الفعلية.</p>
              </button>
              <button type="button" onClick={() => navigate("/admin/platform-monitor")} className="rounded-2xl border border-border bg-card p-5 text-right transition hover:shadow-md">
                <Activity className="mb-3 h-5 w-5 text-amber-600" />
                <p className="font-bold text-foreground">حالة المنصة</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">التحقق التشغيلي موجود في المراقب؛ لا تعرض هذه الصفحة كلمة «سليم» دون قياس.</p>
              </button>
            </section>
          </>
        )}

        <section>
          <h2 className="mb-3 text-base font-bold text-foreground">الوصول السريع</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "اللوجستيات", icon: Truck, path: "/sectors/logistics" },
              { label: "التقارير", icon: BarChart3, path: "/reports" },
              { label: "المستندات", icon: FileText, path: "/documents" },
              { label: "القطاعات", icon: Building2, path: "/hub" },
              { label: "العمليات الحية", icon: Activity, path: "/live" },
              { label: "الشحنات", icon: Package, path: "/logistics/shipments" },
            ].map((item) => (
              <button
                type="button"
                key={item.path}
                onClick={() => navigate(item.path)}
                className="rounded-xl border border-border bg-card p-3 text-center transition hover:bg-secondary/50 focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                <item.icon size={18} className="mx-auto mb-1 text-muted-foreground" />
                <p className="text-xs font-medium text-foreground">{item.label}</p>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
