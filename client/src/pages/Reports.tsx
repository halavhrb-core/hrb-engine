import { BarChart3, Building2, FileText, Loader2, Package, Truck, Users } from "lucide-react";
import { trpc } from "@/lib/trpc";

const numberFormatter = new Intl.NumberFormat("ar-SA");
const currencyFormatter = new Intl.NumberFormat("ar-SA", {
  style: "currency",
  currency: "SAR",
  maximumFractionDigits: 0,
});

export default function Reports() {
  const modulesQuery = trpc.modules.current.useQuery(undefined, { staleTime: 60_000, retry: 1 });
  const kpisQuery = trpc.dashboard.kpis.useQuery(undefined, { retry: 1 });
  const permissions = modulesQuery.data?.access.permissions ?? [];
  const canViewFleet = permissions.includes("*") || permissions.includes("fleet");
  const showLogistics = (modulesQuery.data?.enabledModules.includes("logistics") ?? false) && canViewFleet;
  const shipmentsQuery = trpc.dashboard.recentShipments.useQuery(undefined, {
    enabled: showLogistics,
    retry: 1,
  });

  const loading = modulesQuery.isLoading || kpisQuery.isLoading || (showLogistics && shipmentsQuery.isLoading);
  const failed = modulesQuery.isError || kpisQuery.isError || (showLogistics && shipmentsQuery.isError);
  const kpis = kpisQuery.data;

  const summary = [
    { id: "customers", label: "العملاء", value: numberFormatter.format(kpis?.customers ?? 0), icon: Users },
    { id: "invoices", label: "الفواتير", value: numberFormatter.format(kpis?.invoices ?? 0), icon: FileText },
    { id: "locations", label: "المواقع", value: numberFormatter.format(kpis?.locations ?? 0), icon: Building2 },
    { id: "invoiced-total", label: "إجمالي الفواتير المسجلة", value: currencyFormatter.format(kpis?.invoicedTotal ?? 0), icon: BarChart3 },
    ...(showLogistics
      ? [
          { id: "shipments", label: "الشحنات", value: numberFormatter.format(kpis?.shipments ?? 0), icon: Package },
          { id: "trips", label: "الرحلات", value: numberFormatter.format(kpis?.trips ?? 0), icon: Truck },
        ]
      : []),
  ];

  const statusCounts = (shipmentsQuery.data ?? []).reduce<Record<string, number>>((counts, shipment) => {
    const status = shipment.status || "unknown";
    counts[status] = (counts[status] ?? 0) + 1;
    return counts;
  }, {});

  const statusLabels: Record<string, string> = {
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
    unknown: "غير محددة",
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (failed) {
    return (
      <div className="p-6" dir="rtl">
        <div className="rounded-2xl border border-red-100 bg-red-50 p-6 text-center">
          <h1 className="font-bold text-red-800">تعذر إعداد التقرير</h1>
          <p className="mt-2 text-sm text-red-600">لم تُعرض نسب أو أرقام بديلة.</p>
          <button
            type="button"
            onClick={() => {
              modulesQuery.refetch();
              kpisQuery.refetch();
              if (showLogistics) shipmentsQuery.refetch();
            }}
            className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 md:p-6" dir="rtl">
      <header className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
          <BarChart3 className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-gray-900">التقارير المؤسسية</h1>
          <p className="text-sm text-gray-500">{modulesQuery.data?.tenant.name}</p>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
        {summary.map(item => {
          const Icon = item.icon;
          return (
            <article key={item.id} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-center gap-2">
                <Icon className="h-4 w-4 text-blue-600" />
                <span className="text-xs text-gray-500">{item.label}</span>
              </div>
              <p className="break-words text-xl font-bold text-gray-900">{item.value}</p>
            </article>
          );
        })}
      </section>

      <section className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-gray-900">مصادر التقرير</h2>
        <p className="mt-2 text-sm leading-6 text-gray-500">
          هذه الملخصات محسوبة من سجلات المؤسسة الحالية في قاعدة البيانات. لا توجد نسب نمو أو مقارنات زمنية مصطنعة؛ ستظهر المقارنات عند توفير سلسلة زمنية فعلية للفترة المطلوبة.
        </p>
      </section>

      {showLogistics && (
        <section className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-gray-900">توزيع حالة آخر الشحنات</h2>
          {Object.keys(statusCounts).length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-400">لا توجد بيانات تشغيلية حتى الآن</p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(statusCounts).map(([status, count]) => (
                <div key={status} className="flex items-center justify-between rounded-lg bg-gray-50 p-3">
                  <span className="text-sm text-gray-600">{statusLabels[status] ?? status}</span>
                  <span className="font-bold text-gray-900">{numberFormatter.format(count)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
