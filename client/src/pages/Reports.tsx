import { BarChart3, Building2, Factory, FileText, Loader2, Package, ShoppingCart, Truck, Users, Wrench } from "lucide-react";
import { trpc } from "@/lib/trpc";

const numberFormatter = new Intl.NumberFormat("ar-SA");
const currencyFormatter = new Intl.NumberFormat("ar-SA", {
  style: "currency",
  currency: "SAR",
  maximumFractionDigits: 0,
});

export default function Reports() {
  const modulesQuery = trpc.modules.current.useQuery(undefined, { staleTime: 60_000, retry: 1 });
  const permissions = modulesQuery.data?.access.permissions ?? [];
  const hasPermission = (permission: string) => permissions.includes("*") || permissions.includes(permission);
  const canViewReports = hasPermission("reports");
  const canViewCrm = hasPermission("crm");
  const canViewAccounting = hasPermission("accounting");
  const canViewLocations = hasPermission("locations");
  const canViewFleet = hasPermission("fleet");
  const factoryMode = modulesQuery.data?.activityTemplate === "FACTORY";
  const showLogistics = canViewReports
    && (modulesQuery.data?.enabledModules.includes("logistics") ?? false)
    && canViewFleet;

  const summaryQuery = trpc.dashboard.reportSummary.useQuery(undefined, {
    enabled: canViewReports,
    retry: 1,
  });
  const shipmentsQuery = trpc.dashboard.recentShipments.useQuery(undefined, {
    enabled: showLogistics,
    retry: 1,
  });

  const manufacturingQuery = trpc.manufacturing.summary.useQuery(undefined, {
    enabled: canViewReports && factoryMode,
    retry: 1,
  });
  const inventoryQuery = trpc.inventory.getStats.useQuery(undefined, {
    enabled: canViewReports && factoryMode,
    retry: 1,
  });
  const purchasingQuery = trpc.purchasing.listOrders.useQuery({ limit: 200 }, {
    enabled: canViewReports && factoryMode,
    retry: 1,
  });
  const maintenanceQuery = trpc.maintenance.summary.useQuery(undefined, {
    enabled: canViewReports && factoryMode,
    retry: 1,
  });
  const hrQuery = trpc.hr.getStats.useQuery(undefined, {
    enabled: canViewReports && factoryMode,
    retry: 1,
  });
  const financeQuery = trpc.accounting.getFinancialSummary.useQuery(undefined, {
    enabled: canViewReports && factoryMode,
    retry: 1,
  });

  const factoryLoading = factoryMode && (
    manufacturingQuery.isLoading
    || inventoryQuery.isLoading
    || purchasingQuery.isLoading
    || maintenanceQuery.isLoading
    || hrQuery.isLoading
    || financeQuery.isLoading
  );
  const factoryFailed = factoryMode && (
    manufacturingQuery.isError
    || inventoryQuery.isError
    || purchasingQuery.isError
    || maintenanceQuery.isError
    || hrQuery.isError
    || financeQuery.isError
  );
  const loading = modulesQuery.isLoading
    || (canViewReports && summaryQuery.isLoading)
    || (showLogistics && shipmentsQuery.isLoading)
    || factoryLoading;
  const failed = modulesQuery.isError
    || (canViewReports && summaryQuery.isError)
    || (showLogistics && shipmentsQuery.isError)
    || factoryFailed;
  const summaryData = summaryQuery.data;

  const inventory = inventoryQuery.data as {
    total_items?: number;
    low_stock?: number;
    warehouses?: number;
  } | undefined;
  const summary = factoryMode
    ? [
        { id: "products", label: "منتجات المصنع", value: numberFormatter.format(manufacturingQuery.data?.productCount ?? 0), icon: Factory },
        { id: "batches", label: "دفعات قيد الإنتاج", value: numberFormatter.format(manufacturingQuery.data?.inProgressCount ?? 0), icon: Factory },
        { id: "inventory", label: "مواد وأصناف المخزون", value: numberFormatter.format(inventory?.total_items ?? 0), icon: Package },
        { id: "low-stock", label: "أصناف تحت الحد", value: numberFormatter.format(inventory?.low_stock ?? 0), icon: Package },
        { id: "purchase-orders", label: "أوامر الشراء", value: numberFormatter.format(purchasingQuery.data?.length ?? 0), icon: ShoppingCart },
        { id: "maintenance", label: "أوامر صيانة مفتوحة", value: numberFormatter.format(maintenanceQuery.data?.openOrders ?? 0), icon: Wrench },
        { id: "employees", label: "الموظفون النشطون", value: numberFormatter.format(hrQuery.data?.active ?? 0), icon: Users },
        { id: "pending-journals", label: "قيود مالية معلقة", value: numberFormatter.format(financeQuery.data?.pendingEntries ?? 0), icon: FileText },
      ]
    : [
        ...(canViewCrm
          ? [{ id: "customers", label: "العملاء", value: numberFormatter.format(summaryData?.customers ?? 0), icon: Users }]
          : []),
        ...(canViewAccounting
          ? [
              { id: "invoices", label: "الفواتير", value: numberFormatter.format(summaryData?.invoices ?? 0), icon: FileText },
              { id: "invoiced-total", label: "إجمالي الفواتير المسجلة", value: currencyFormatter.format(summaryData?.invoicedTotal ?? 0), icon: BarChart3 },
            ]
          : []),
        ...(canViewLocations
          ? [{ id: "locations", label: "المواقع", value: numberFormatter.format(summaryData?.locations ?? 0), icon: Building2 }]
          : []),
        ...(showLogistics
          ? [
              { id: "shipments", label: "الشحنات", value: numberFormatter.format(summaryData?.shipments ?? 0), icon: Package },
              { id: "trips", label: "الرحلات", value: numberFormatter.format(summaryData?.trips ?? 0), icon: Truck },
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

  if (!modulesQuery.isLoading && !modulesQuery.isError && modulesQuery.data && !canViewReports) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-6" dir="rtl">
        <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm">
          <h1 className="font-bold text-gray-900">غير مصرح بعرض التقارير</h1>
          <p className="mt-2 text-sm text-gray-500">لم تُطلب أي بيانات تقريرية من الخادم.</p>
        </div>
      </div>
    );
  }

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
              if (canViewReports) summaryQuery.refetch();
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
          <h1 className="text-xl font-bold text-gray-900">{factoryMode ? "تقارير المصنع" : "التقارير المؤسسية"}</h1>
          <p className="text-sm text-gray-500">{modulesQuery.data?.tenant.name}</p>
        </div>
      </header>

      {summary.length > 0 ? (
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
      ) : (
        <section className="rounded-xl border border-gray-100 bg-white p-6 text-center text-sm text-gray-500 shadow-sm">
          لا توجد ملخصات متاحة ضمن صلاحيات الحساب الحالية.
        </section>
      )}

      <section className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-gray-900">مصادر التقرير</h2>
        <p className="mt-2 text-sm leading-6 text-gray-500">
          {factoryMode
            ? "هذه المؤشرات محسوبة مباشرة من محركات الإنتاج والمخزون والمشتريات والصيانة والموظفين والمالية داخل المؤسسة الحالية."
            : "هذه الملخصات محسوبة من سجلات المؤسسة الحالية، وكل مجموعة بيانات تتطلب صلاحية مجالها. لا توجد نسب نمو أو مقارنات زمنية مصطنعة."}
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
