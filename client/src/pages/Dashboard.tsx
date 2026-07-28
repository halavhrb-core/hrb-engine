import {
  Activity,
  BarChart3,
  Building2,
  DollarSign,
  Eye,
  EyeOff,
  FileText,
  Layers3,
  Loader2,
  MapPin,
  Package,
  ShieldCheck,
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
  const disabledOperatingModules = moduleData
    ? moduleData.catalog.filter(
        module => module.kind !== "core" && !moduleData.enabledModules.includes(module.id),
      )
    : [];
  const roleLabels: Record<string, string> = {
    admin: "مدير المنصة",
    operations_manager: "مدير العمليات",
    readonly_manager: "مدير للقراءة",
  };
  const roleCode = moduleData?.access.role || "";
  const roleLabel = roleLabels[roleCode] || roleCode || "غير محدد";
  const permissionsLabel = permissions.includes("*")
    ? "صلاحية شاملة"
    : `${numberFormatter.format(permissions.length)} صلاحية`;

  const retry = () => {
    modulesQuery.refetch();
    if (canViewDashboard) kpisQuery.refetch();
    if (showLogistics) recentShipmentsQuery.refetch();
  };

  if (!modulesQuery.isLoading && !modulesQuery.isError && moduleData && !canViewDashboard) {
    return (
      <div className="executive-dashboard flex min-h-[50vh] items-center justify-center p-6" dir="rtl">
        <section className="executive-panel w-full max-w-md p-6 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-amber-300" />
          <h1 className="mt-3 text-lg font-bold text-white">غير مصرح بعرض مركز القيادة</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            لا يملك حسابك صلاحية لوحة التحكم، ولم تُطلب أي مؤشرات تشغيلية من الخادم.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="executive-dashboard space-y-5" dir="rtl">
      <section className="executive-hero">
        <div className="relative z-10 flex flex-col gap-4 md:flex-row md:items-center">
          <div className="executive-brand-icon">
            <Building2 className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-amber-200">مركز القيادة التنفيذي</p>
            <h1 className="mt-1 truncate text-xl font-bold text-white">
              {moduleData?.tenant.name || "المؤسسة الحالية"}
            </h1>
            <p className="mt-1 text-xs leading-5 text-slate-400">
              مؤشرات حقيقية حسب المؤسسة والدور والصلاحيات الممنوحة.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className={`executive-status ${hasError ? "is-error" : ""}`}>
                <span className="executive-status-dot" />
                {isLoading ? "جاري التحقق من الاتصال" : hasError ? "تعذر تحميل البيانات" : "البيانات متصلة"}
              </span>
              <span className="rounded-full border border-amber-300/15 bg-amber-300/5 px-3 py-1.5 text-xs text-amber-100">
                {roleLabel} · {permissionsLabel}
              </span>
            </div>
          </div>
          <div className="executive-summary-card">
            <p className="text-2xl font-bold text-amber-200">{moduleData?.enabledModules.length ?? 0}</p>
            <p className="mt-1 text-xs text-slate-400">وحدة مفعلة</p>
          </div>
        </div>
      </section>

      <div className="executive-section-title">
        <BarChart3 className="h-5 w-5" />
        <h2>المؤشرات المتاحة لحسابك</h2>
      </div>

      {hasError && (
        <section className="rounded-2xl border border-red-400/20 bg-red-950/20 p-5 text-center">
          <h3 className="font-bold text-red-200">تعذر تحميل البيانات التشغيلية</h3>
          <p className="mt-1 text-sm text-red-300/80">لم تُعرض أرقام بديلة أو بيانات وهمية.</p>
          <button type="button" onClick={retry} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white">
            إعادة المحاولة
          </button>
        </section>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-amber-300" />
        </div>
      ) : !hasError ? (
        <>
          {cards.length > 0 ? (
            <section className="executive-kpi-grid">
              {cards.map(card => {
                const CardIcon = card.icon;
                return (
                  <article key={card.id} className="executive-kpi-card">
                    <div className="flex items-start gap-3">
                      <div className="executive-kpi-icon">
                        <CardIcon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs text-slate-400">{card.label}</p>
                        <p className="mt-1 break-words text-lg font-bold text-white">{card.value}</p>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          ) : (
            <section className="executive-panel p-6 text-center text-sm text-slate-400">
              لا توجد مؤشرات متاحة ضمن صلاحيات الحساب الحالية.
            </section>
          )}

          <section className="executive-panel">
            <div className="executive-panel-header">
              <ShieldCheck className="h-5 w-5 text-amber-300" />
              <div>
                <h3 className="font-bold text-white">نطاق الرؤية حسب التفويض</h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  الحزم أدناه مأخوذة من إعداد المؤسسة، وليست قائمة تجريبية.
                </p>
              </div>
            </div>
            <div className="grid gap-4 p-4 lg:grid-cols-2">
              <div>
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-emerald-300">
                  <Eye className="h-4 w-4" />
                  الحزم القطاعية والخدمية المفعلة
                </div>
                {operatingModules.length === 0 ? (
                  <p className="executive-module text-sm text-slate-400">
                    لا توجد حزم قطاعية أو خدمية مفعلة لهذه المؤسسة.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {operatingModules.map(module => (
                      <div key={module.id} className="executive-module">
                        <p className="text-sm font-semibold text-slate-100">{module.labelAr}</p>
                        <p className="mt-1 text-[11px] leading-5 text-slate-400">{module.descriptionAr}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-red-300">
                  <EyeOff className="h-4 w-4" />
                  غير مفعّل على مستوى المؤسسة
                </div>
                {disabledOperatingModules.length === 0 ? (
                  <p className="executive-module text-sm text-slate-400">
                    جميع الحزم القطاعية والخدمية في السجل مفعلة.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {disabledOperatingModules.map(module => (
                      <div key={module.id} className="executive-module is-disabled">
                        <p className="text-sm font-semibold">{module.labelAr}</p>
                        <p className="mt-1 text-[11px] leading-5 text-red-200/55">{module.descriptionAr}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {showLogistics ? (
            <section className="executive-panel">
              <div className="executive-panel-header">
                <Activity className="h-5 w-5 text-amber-300" />
                <h3 className="font-bold text-white">آخر الشحنات</h3>
              </div>
              {(recentShipmentsQuery.data ?? []).length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-slate-400">لا توجد بيانات تشغيلية حتى الآن</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="executive-table">
                    <thead>
                      <tr>
                        <th>الرقم</th>
                        <th>من</th>
                        <th>إلى</th>
                        <th>الحالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(recentShipmentsQuery.data ?? []).slice(0, 5).map(shipment => (
                        <tr key={shipment.id}>
                          <td className="font-mono text-xs">{shipment.shipmentNumber}</td>
                          <td>{shipment.originCity || "—"}</td>
                          <td>{shipment.destinationCity || "—"}</td>
                          <td className="text-xs">{statusLabel(shipment.status)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : (
            <section className="executive-panel p-5">
              <div className="flex items-center gap-2">
                <Layers3 className="h-5 w-5 text-amber-300" />
                <h3 className="font-bold text-white">الخدمات اللوجستية</h3>
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                لا تظهر مؤشرات الشحنات لأن الحزمة غير مفعلة أو لأن الحساب لا يملك صلاحية الأسطول.
              </p>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}
