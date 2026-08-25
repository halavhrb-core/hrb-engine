import { useState } from "react";
import { Building2, Loader2, Plus, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { EmptyState } from "@/components/EmptyState";

type CustomerForm = {
  name: string;
  customerType: "company" | "individual";
  commercialRegNo: string;
  vatNumber: string;
  contactName: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  creditLimit: string;
  paymentTermsDays: string;
};

const initialForm: CustomerForm = {
  name: "",
  customerType: "company",
  commercialRegNo: "",
  vatNumber: "",
  contactName: "",
  phone: "",
  email: "",
  city: "",
  address: "",
  creditLimit: "",
  paymentTermsDays: "",
};

export default function Customers() {
  const customersQuery = trpc.customers.list.useQuery({ page: 1, limit: 50 }, { retry: 1 });
  const createMutation = trpc.customers.create.useMutation({
    onSuccess: async () => {
      await customersQuery.refetch();
      setShowForm(false);
      setForm(initialForm);
    },
  });
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(initialForm);
  const customers = customersQuery.data?.data ?? [];

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    createMutation.mutate({
      name: form.name.trim(),
      customerType: form.customerType,
      commercialRegNo: form.commercialRegNo.trim() || undefined,
      vatNumber: form.vatNumber.trim() || undefined,
      contactName: form.contactName.trim() || undefined,
      phone: form.phone.trim() || undefined,
      email: form.email.trim() || undefined,
      city: form.city.trim() || undefined,
      address: form.address.trim() || undefined,
      creditLimit: form.creditLimit === "" ? undefined : Number(form.creditLimit),
      paymentTermsDays: form.paymentTermsDays === "" ? undefined : Number(form.paymentTermsDays),
    });
  };

  return (
    <div className="space-y-4 p-4 md:p-6" dir="rtl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Building2 className="h-6 w-6 text-green-600" />
            العملاء وإدارة العلاقات
          </h1>
          <p className="mt-1 text-sm text-gray-500">السجلات المعروضة خاصة بالمؤسسة المرتبطة بالجلسة.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm(true)}
          disabled={customersQuery.isError}
          className="flex items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-white transition-all hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          إضافة عميل
        </button>
      </div>

      {customersQuery.isError ? (
        <section className="rounded-xl border border-red-100 bg-red-50 p-6 text-center">
          <h2 className="font-bold text-red-800">تعذر تحميل العملاء</h2>
          <p className="mt-1 text-sm text-red-600">لم تُعرض سجلات بديلة أو تجريبية.</p>
          <button
            type="button"
            onClick={() => customersQuery.refetch()}
            className="mt-4 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white"
          >
            إعادة المحاولة
          </button>
        </section>
      ) : customersQuery.isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-green-600" />
        </div>
      ) : customers.length === 0 ? (
        <EmptyState
          icon="users"
          title="لا يوجد عملاء"
          description="أضف أول عميل لبدء إدارة علاقات المؤسسة التجارية"
          action={(
            <button type="button" onClick={() => setShowForm(true)} className="rounded-lg bg-green-600 px-4 py-2 text-white">
              إضافة عميل
            </button>
          )}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-right font-medium text-gray-600">الاسم</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">الجوال</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">المدينة</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">السجل التجاري</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">الرقم الضريبي</th>
                <th className="px-4 py-3 text-right font-medium text-gray-600">الحالة</th>
              </tr>
            </thead>
            <tbody>
              {customers.map(customer => (
                <tr key={customer.id} className="border-t transition-colors hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium">{customer.name}</td>
                  <td className="px-4 py-3 font-mono text-xs">{customer.phone ?? "—"}</td>
                  <td className="px-4 py-3">{customer.city ?? "—"}</td>
                  <td className="px-4 py-3">{customer.commercialRegNo ?? "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs">{customer.vatNumber ?? "—"}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs font-medium ${
                      customer.status === "active"
                        ? "bg-green-100 text-green-800"
                        : customer.status === "blocked"
                          ? "bg-red-100 text-red-800"
                          : "bg-gray-100 text-gray-700"
                    }`}>
                      {customer.status === "active" ? "نشط" : customer.status === "blocked" ? "محظور" : "غير نشط"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowForm(false)}>
          <div className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-xl bg-white p-6" onClick={event => event.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">إضافة عميل</h2>
              <button type="button" onClick={() => setShowForm(false)} className="rounded p-1 hover:bg-gray-100" aria-label="إغلاق">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="text-sm font-medium text-gray-700">اسم الشركة أو العميل</label>
                <input
                  value={form.name}
                  onChange={event => setForm(current => ({ ...current, name: event.target.value }))}
                  className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  maxLength={255}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-sm font-medium text-gray-700">نوع العميل</label>
                  <select
                    value={form.customerType}
                    onChange={event => setForm(current => ({ ...current, customerType: event.target.value as CustomerForm["customerType"] }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="company">منشأة</option>
                    <option value="individual">فرد</option>
                  </select>
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700">اسم جهة الاتصال</label>
                  <input
                    value={form.contactName}
                    onChange={event => setForm(current => ({ ...current, contactName: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    maxLength={255}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-sm font-medium text-gray-700">الجوال</label>
                  <input
                    value={form.phone}
                    onChange={event => setForm(current => ({ ...current, phone: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    maxLength={20}
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700">البريد</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={event => setForm(current => ({ ...current, email: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    maxLength={320}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-sm font-medium text-gray-700">الرقم الضريبي</label>
                  <input
                    value={form.vatNumber}
                    onChange={event => setForm(current => ({ ...current, vatNumber: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 font-mono outline-none focus:ring-2 focus:ring-blue-500"
                    maxLength={20}
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700">السجل التجاري</label>
                  <input
                    value={form.commercialRegNo}
                    onChange={event => setForm(current => ({ ...current, commercialRegNo: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 font-mono outline-none focus:ring-2 focus:ring-blue-500"
                    maxLength={20}
                    dir="ltr"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-sm font-medium text-gray-700">المدينة</label>
                  <input
                    value={form.city}
                    onChange={event => setForm(current => ({ ...current, city: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    maxLength={100}
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700">حد الائتمان (ر.س)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.creditLimit}
                    onChange={event => setForm(current => ({ ...current, creditLimit: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="text-sm font-medium text-gray-700">العنوان</label>
                  <input
                    value={form.address}
                    onChange={event => setForm(current => ({ ...current, address: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                    maxLength={2000}
                  />
                </div>
                <div>
                  <label className="text-sm font-medium text-gray-700">مهلة السداد (يوم)</label>
                  <input
                    type="number"
                    min="0"
                    max="3650"
                    step="1"
                    value={form.paymentTermsDays}
                    onChange={event => setForm(current => ({ ...current, paymentTermsDays: event.target.value }))}
                    className="mt-1 w-full rounded-lg border p-2 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {createMutation.isError && (
                <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  فشل حفظ العميل. راجع البيانات وأعد المحاولة.
                </p>
              )}

              <button
                type="submit"
                disabled={createMutation.isPending || !form.name.trim()}
                className="w-full rounded-lg bg-green-600 py-2.5 font-medium text-white transition-all hover:bg-green-700 disabled:opacity-50"
              >
                {createMutation.isPending ? "جاري الإضافة..." : "إضافة العميل"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
