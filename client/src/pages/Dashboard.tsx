import {
  Activity,
  BarChart3,
  Building2,
  DollarSign,
  FileText,
  Loader2,
  MapPin,
  Package,
  Truck,
  Users,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

const numberFormatter = new Intl.NumberFormat("ar-SA");
const currencyFormatter = new Intl.NumberFormat("ar-SA", {
  style: "currency",
  currency: "SAR",
  maximumFractionDigits: 0,
});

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

export default function Dashboard() {
  const modulesQuery = trpc.modules.current.useQuery(undefined, { staleTime: 60_000, retry: 1 });
  const moduleData = modulesQuery.data;
  const permissions = moduleData?.access.permissions ?? [];
  const hasPermission = (permission: string) => permissions.includes("*") || permissions.includes(permission);
  const canViewDashboard = hasPermission("dashboard");
  const canViewCrm = hasPermission("crm");
  const canViewAccounting = hasPermission("accounting");
  const canViewLocations = hasPermission("locations");
  const canViewFleet = hasPermission("fleet");
  const showLogistics = canViewDashboard
    && (moduleData?.enabledModules.includes("logistics") ?? false)
    && canViewFleet;

  const kpisQuery = trpc.dashboard.kpis.useQuery(undefined, {
    enabled: canViewDashboard,
    retry: 1,
  });
  const recentShipmentsQuery = trpc.dashboard.recentShipments.useQuery(undefined, {
    enabled: showLogistics,
    retry: 1,
  });

  const hasError = modulesQuery.isError
    || (canViewDashboard && kpisQuery.isError)
    || (showLogistics && recentShipmentsQuery.isError);
  const isLoading = modulesQuery.isLoading
    || (canViewDashboard && kpisQuery.isLoading)
    || (showLogistics && recentShipmentsQuery.isLoading);
  const kpis = kpisQuery.data;

  const cards = [
    ...(canViewCrm
      ? [{ id: "customers", label: "العملاء", value: numberFormatter.format(kpis?.customers ?? 0), icon: Users }]
      : []),
    ...(canViewAccounting
      ? [
          { id: "invoices", label: "الفواتير", value: numberFormatter.format(kpis?.invoices ?? 0), icon: FileText },
          { id: "invoiced-total", label: "إجمالي الفواتير المسجلة", value: currencyFormatter.format(kpis?.invoicedTotal ?? 0), icon: DollarSign },
        ]
      : []),
    ...(canViewLocations
      ? [{ id: "locations", label: "المواقع والأصول", value: numberFormatter.format(kpis?.locations ?? 0), icon: Building2 }]
      : []),
    ...(showLogistics
      ? [
          { id: "shipments", label: "الشحنات", value: numberFormatter.format(kpis?.shipments ?? 0), icon: Package },
          { id: "trips", label: "الرحلات", value: numberFormatter.format(kpis?.trips ?? 0), icon: MapPin },
          { id: "vehicles", label: "المركبات", value: numberFormatter.format(kpis?.vehicles ?? 0), icon: Truck },
          { id: "drivers", label: "السائقون", value: numberFormatter.format(kpis?.drivers ?? 0), icon: Users },
        ]
      : []),
  ];

  const operatingModules = moduleData
    ? moduleData.catalog.filter(
        module => module.kind !== "core" && moduleData.enabledModules.includes(module.id),
      )
    : [];

  const retry = () => {
    modulesQuery.refetch();
    if (canViewDashboard) kpisQuery.refetch();
    if (showLogistics) recentShipmentsQuery.refetch();
  };

  if (!modulesQuery.isLoading && !modulesQuery.isError && moduleData && !canViewDashboard) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center p-6" dir="rtl">
        <section className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold text-gray-900">غير مصرح بعرض مركز القيادة</h1>
          <p className="mt-2 text-sm leading-6 text-gray-500">
            لا يملك حسابك صلاحية لوحة التحكم، ولم تُطلب أي مؤشرات تشغيلية من الخادم.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 md:p-6" dir="rtl">
      <section className="rounded-2xl border border-blue-100 bg-gradient-to-l from-blue-700 to-blue-900 p-5 text-white">
        <div className="flex flex-col gap-4 md:flex-row md:items-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/10">
            <Building2 className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-blue-200">مركز القيادة المؤسسي</p>
            <h1 className="truncate text-xl font-bold">{moduleData?.tenant.name || "المؤسسة الحالية"}</h1>
            <p className="mt-1 text-xs text-blue-200">
              كل مؤشر أدناه مرتبط ببيانات المؤسسة وبصلاحية مجاله، وليس بمجرد فتح الصفحة.
            </p>
          </div>
          <div className="rounded-xl bg-white/10 px-4 py-3 text-center">
            <p className="text-2xl font-bold">{moduleData?.enabledModules.length ?? 0}</p>
            <p className="text-xs text-blue-200">وحدة مفعلة</p>
          </div>
        </div>
      </section>

      <div className="flex items-center gap-2">
        <BarChart3 className="h-6 w-6 text-blue-600" />
        <h2 className="text-2xl font-bold text-gray-900">لوحة التحكم العامة</h2>
      </div>

      {hasError && (
        <section className="rounded-2xl border border-red-100 bg-red-50 p-5 text-center">
          <h3 className="font-bold text-red-800">تعذر تحميل البيانات التشغيلية</h3>
          <p className="mt-1 text-sm text-red-600">لم تُعرض أي أرقام بديلة أو بيانات وهمية.</p>
          <button type="button" onClick={retry} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white">
            إعادة المحاولة
          </button>
        </section>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
        </div>
      ) : !hasError ? (
        <>
          {cards.length > 0 ? (
            <section className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
              {cards.map(card => {
                const CardIcon = card.icon;
                return (
                  <article key={card.id} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm transition-shadow hover:shadow-md">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                        <CardIcon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs text-gray-500">{card.label}</p>
                        <p className="mt-1 break-words text-lg font-bold text-gray-900">{card.value}</p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          ) : (
            <section className="rounded-xl border border-gray-100 bg-white p-6 text-center text-sm text-gray-500 shadow-sm">
              لا توجد مؤشرات متاحة ضمن صلاحيات الحساب الحالية.
            </section>
          )}

          {showLogistics ? (
            <section className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
              <div className="flex items-center gap-2 border-b border-gray-100 p-4">
                <Activity className="h-4 w-4 text-blue-600" />
                <h3 className="font-bold text-gray-900">آخر الشحنات</h3>
              </div>
              {(recentShipmentsQuery.data ?? []).length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-gray-400">لا توجد بيانات تشغيلية حتى الآن</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-4 py-3 text-right font-medium text-gray-600">الرقم</th>
                        <th className="px-4 py-3 text-right font-medium text-gray-600">من</th>
                        <th className="px-4 py-3 text-right font-medium text-gray-600">إلى</th>
                        <th className="px-4 py-3 text-right font-medium text-gray-600">الحالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(recentShipmentsQuery.data ?? []).slice(0, 5).map(shipment => (
                        <tr key={shipment.id} className="border-t border-gray-100 hover:bg-gray-50">
                          <td className="px-4 py-3 font-mono text-xs">{shipment.shipmentNumber}</td>
                          <td className="px-4 py-3">{shipment.originCity || "—"}</td>
                          <td className="px-4 py-3">{shipment.destinationCity || "—"}</td>
                          <td className="px-4 py-3 text-xs">{statusLabel(shipment.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : (
            <section className="rounded-xl border border-gray-100 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-blue-600" />
                <h3 className="font-bold text-gray-900">الحزم التشغيلية المفعلة</h3>
              </div>
              {operatingModules.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-400">لا توجد حزم قطاعية أو خدمية مفعلة لهذه المؤسسة حتى الآن</p>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  {operatingModules.map(module => (
                    <span key={module.id} className="rounded-full border border-blue-100 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800">
                      {module.labelAr}
                    </span>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
