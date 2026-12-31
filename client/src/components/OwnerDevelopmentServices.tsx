import OwnerMaintenancePanel from "./OwnerMaintenancePanel";
import { useState } from "react";
import { trpc } from "@/lib/trpc";

const STATUS_LABELS = { READY_INTERNAL: "جاهزة داخليًا للمالك", PLANNED: "لم يكتمل التنفيذ", INCOMPLETE: "يحتاج استكمالًا أو اختبارًا", RECOVERED_SOURCE: "مصدر محفوظ غير مدمج" } as const;
// Match the displayed brand "مَدار" when the owner types "مدار".
function searchText(value: string) {
  return value.trim().replace(/[\u064B-\u0652]/g, "");
}

export default function OwnerDevelopmentServices() {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const query = trpc.serviceDevelopment.list.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });
  if (query.isLoading) return <p className="py-6 text-slate-500">جارٍ تحميل الخدمات المحجوبة…</p>;
  if (query.isError) return <p role="alert" className="py-6 text-red-700">تعذر عرض الخدمات. يلزم حساب مالك المنصة المعتمد.</p>;
  const services = [...(query.data?.services ?? [])].sort((a, b) => a.priority.localeCompare(b.priority));
  const term = searchText(search);
  const current = services.find(service => service.id === selected);
  return <div className="mt-5 space-y-4">
    <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">هذه الخدمات محجوبة عن المستخدمين حتى اكتمال التنفيذ والتحقق. عرضها هنا لا يعني جاهزيتها، ولا يفعّل إرسالًا أو صرفًا أو نشرًا.</p>
    <label className="block text-sm font-bold">بحث في الخدمات<input value={search} onChange={event => setSearch(event.target.value)} className="mt-2 block w-full rounded-xl border p-3 font-normal" placeholder="الصيانة، التنبؤ، الرواتب…" /></label>
    {([true, false] as const).map(internal => <section key={String(internal)} className={internal ? "rounded-xl border-2 border-blue-600 p-4" : "rounded-xl border-2 border-amber-500 p-4"}>
      <h2 className="mb-3 font-bold">{internal ? "خدمات التشغيل الداخلي للمالك" : "خدمات قيد التطوير — تشغيل محجوب"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">{services.filter(service => (service.status === "READY_INTERNAL") === internal && searchText(service.labelAr).includes(term)).map(service => <button type="button" key={service.id} onClick={() => setSelected(service.id)} className="rounded-xl border bg-white p-4 text-right hover:border-blue-400">
        {"moduleKey" in service && service.moduleKey === "madar_stores" &&
          <span className="mb-1 block text-xs font-bold text-blue-800">أساسيات التجارة في مَدار</span>}
        <span className="block font-bold">{service.labelAr}</span><span className="mt-2 block text-xs text-slate-600">{STATUS_LABELS[service.status]} · محجوبة عن العميل</span>
      </button>)}</div>
    </section>)}
    {current && <section className="rounded-xl border border-blue-200 bg-blue-50 p-4" aria-label="تفاصيل الخدمة المحجوبة">
      <h3 className="font-bold">{current.labelAr}</h3><p className="mt-2 text-sm">ما يلزم للاكتمال: {current.acceptance}</p><p className="mt-3 text-xs text-slate-600">الأساس المعاد استخدامه: <bdi>{current.reuse}</bdi></p>
      <p className="mt-2 text-sm font-bold text-amber-800">لا تتاح للعميل في هذه المرحلة.</p>
    </section>}
    {current?.id === "preventive-maintenance" && <OwnerMaintenancePanel />}
  </div>;
}
