import DeliveryPhoto from "./DeliveryPhoto";
import { useMemo, useState } from "react";
import { Loader2, Package, Plus, ShieldCheck, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { EmptyState } from "@/components/EmptyState";

const initialForm = {
  customerId: "",
  originCity: "",
  destinationCity: "",
  cargoType: "",
  weightKg: "",
  declaredValue: "",
};

export default function Shipments() {
  const shipmentsQuery = trpc.shipments.list.useQuery({ page: 1, limit: 50 }, { retry: 1 });
  const customersQuery = trpc.customers.shipmentOptions.useQuery(undefined, { retry: 1 });
  const createMutation = trpc.shipments.create.useMutation({
    onSuccess: async () => {
      await shipmentsQuery.refetch();
      setShowForm(false);
      setForm(initialForm);
    },
  });
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(initialForm);

  const shipments = shipmentsQuery.data?.data ?? [];
  const customers = customersQuery.data ?? [];
  const insuredCount = useMemo(
    () => shipments.filter(shipment => shipment.insuranceActive).length,
    [shipments],
  );

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const customerId = Number.parseInt(form.customerId, 10);
    if (!Number.isSafeInteger(customerId) || customerId <= 0) return;

    createMutation.mutate({
      customerId,
      originCity: form.originCity.trim(),
      destinationCity: form.destinationCity.trim(),
      cargoType: form.cargoType.trim() || undefined,
      weightKg: form.weightKg ? Number.parseFloat(form.weightKg) : undefined,
      declaredValue: form.declaredValue ? Number.parseFloat(form.declaredValue) : undefined,
    });
  };

  const statusLabel = (status: string | null) => ({
    draft: "مسودة",
    pending_approval: "بانتظار الموافقة",
    approved: "معتمدة",
    assigned: "مسندة",
    in_transit: "في الطريق",
    delivered: "تم التسليم",
    pod_confirmed: "مؤكدة",
    invoiced: "مفوترة",
    closed: "مغلقة",
    cancelled: "ملغاة",
  }[status ?? ""] ?? status ?? "—");

  const statusColor = (status: string | null) => ({
    in_transit: "bg-blue-100 text-blue-800",
    delivered: "bg-green-100 text-green-800",
    pending_approval: "bg-yellow-100 text-yellow-800",
    cancelled: "bg-red-100 text-red-800",
    draft: "bg-gray-100 text-gray-700",
  }[status ?? ""] ?? "bg-gray-100 text-gray-600");

  const hasError = shipmentsQuery.isError || customersQuery.isError;
  const canCreate = customers.length > 0;

  return (
    <div className="space-y-4 p-4 md:p-6" dir="rtl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Package className="h-6 w-6 text-purple-600" />
          إدارة الشحنات
        </h1>
        <button
          type="button"
          onClick={() => setShowForm(true)}
          disabled={!canCreate || hasError}
          className="flex items-center justify-center gap-2 rounded-lg bg-purple-600 px-4 py-2 text-white transition-all hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          شحنة جديدة
        </button>
      </div>

      {!shipmentsQuery.isLoading && !shipmentsQuery.isError && shipments.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <ShieldCheck className="h-5 w-5 text-emerald-700" />
          <p className="text-sm text-emerald-800">
            التأمين المفعّل في السجلات: {insuredCount.toLocaleString("ar-SA")} من {shipments.length.toLocaleString("ar-SA")} شحنة
          </p>
        </div>
      )}

      {!customersQuery.isLoading && !customersQuery.isError && customers.length === 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          يجب إضافة عميل حقيقي أولًا قبل إنشاء شحنة. لم يتم اختيار عميل افتراضي تلقائيًا.
        </div>
      )}

      {hasError ? (
        <div className="rounded-xl border border-red-100 bg-red-50 p-6 text-center">
          <h2 className="font-bold text-red-800">تعذر تحميل بيانات الشحنات أو العملاء</h2>
          <p className="mt-1 text-sm text-red-600">لم يتم عرض بيانات بديلة.</p>
          <button
            type="button"
            onClick={() => {
              shipmentsQuery.refetch();
              customersQuery.refetch();
            }}
            className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : shipmentsQuery.isLoading || customersQuery.isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
        </div>
      ) : shipments.length === 0 ? (
        <EmptyState
          icon="package"
          title="لا توجد شحنات"
          description="أنشئ أول شحنة بعد إضافة عميل فعلي"
          action={canCreate ? (
            <button type="button" onClick={() => setShowForm(true)} className="rounded-lg bg-purple-600 px-4 py-2 text-white">
              إنشاء شحنة
            </button>
          ) : undefined}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white shadow">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-right font-medium text-gray-600">رقم الشحنة</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">من</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">إلى</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">نوع البضاعة</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">القيمة</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">التأمين</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">الحالة</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">إثبات التسليم</th>
              </tr>
            </thead>
            <tbody>
              {shipments.map(shipment => (
                <tr key={shipment.id} className="border-t transition-colors hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-xs font-medium">{shipment.trackingNumber}</td>
                  <td className="px-4 py-3">{shipment.origin || "—"}</td>
                  <td className="px-4 py-3">{shipment.destination || "—"}</td>
                  <td className="px-4 py-3">{shipment.cargoType ?? "—"}</td>
                  <td className="px-4 py-3">
                    {(shipment.insuredValue ?? shipment.value)
                      ? `${Number(shipment.insuredValue ?? shipment.value).toLocaleString("ar-SA")} ر.س`
                      : "—"}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {shipment.insuranceActive ? "مفعّل في السجل" : "غير مفعّل"}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs font-medium ${statusColor(shipment.status)}`}>
                      {statusLabel(shipment.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <DeliveryPhoto id={shipment.id} status={shipment.status} refresh={() => shipmentsQuery.refetch()} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowForm(false)}>
          <div className="w-full max-w-md space-y-4 rounded-xl bg-white p-6" onClick={event => event.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">شحنة جديدة</h2>
              <button type="button" onClick={() => setShowForm(false)} className="rounded p-1 hover:bg-gray-100" aria-label="إغلاق">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="text-sm font-medium text-gray-700">العميل</label>
                <select
                  value={form.customerId}
                  onChange={event => setForm(current => ({ ...current, customerId: event.target.value }))}
                  className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  required
                >
                  <option value="">اختر عميلاً مسجلاً</option>
                  {customers.map(customer => (
                    <option key={customer.id} value={customer.id}>{customer.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-sm font-medium text-gray-700">مدينة الشحن</label>
                  <input
                    value={form.originCity}
                    onChange={event => setForm(current => ({ ...current, originCity: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700">مدينة التسليم</label>
                  <input
                    value={form.destinationCity}
                    onChange={event => setForm(current => ({ ...current, destinationCity: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-sm font-medium text-gray-700">نوع البضاعة</label>
                <input
                  value={form.cargoType}
                  onChange={event => setForm(current => ({ ...current, cargoType: event.target.value }))}
                  className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-sm font-medium text-gray-700">الوزن (كجم)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.weightKg}
                    onChange={event => setForm(current => ({ ...current, weightKg: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700">القيمة (ر.س)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.declaredValue}
                    onChange={event => setForm(current => ({ ...current, declaredValue: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {createMutation.isError && (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">فشل إنشاء الشحنة. راجع البيانات وأعد المحاولة.</p>
              )}

              <button
                type="submit"
                disabled={createMutation.isPending || !form.customerId}
                className="w-full rounded-lg bg-purple-600 py-2.5 font-medium text-white transition-all hover:bg-purple-700 disabled:opacity-50"
              >
                {createMutation.isPending ? "جاري الإنشاء..." : "إنشاء الشحنة"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
