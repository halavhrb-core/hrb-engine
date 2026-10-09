import { trpc } from "@/lib/trpc";
import { useNavigate } from "react-router-dom";

export default function BusinessRoomReport({ enabled }: { enabled: boolean }) {
  const report = trpc.tenantAdvisor.dailyReport.useQuery(undefined, { enabled, retry: 1 });
  const navigate = useNavigate();
  if (!enabled) return <section className="rounded-2xl border bg-white p-5" dir="rtl"><h2 className="font-bold">تقرير أعمال المؤسسة</h2><p className="mt-2">أكمل تفعيل بيانات المؤسسة لقراءة التقرير من سجلاتها.</p></section>;
  if (report.isLoading) return <p role="status">جارٍ إعداد تقرير الأعمال…</p>;
  if (report.isError || !report.data) return <section role="alert" className="rounded-2xl border bg-white p-5">تعذر التحقق من تقرير الأعمال. <button onClick={() => void report.refetch()} className="underline">إعادة المحاولة</button></section>;
  const data = report.data;
  return <section className="space-y-4 rounded-3xl border bg-white p-5" dir="rtl">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black">تقرير أعمال المؤسسة</h2><p className="mt-1 text-sm text-slate-600">{data.businessDate} · توقيت الرياض · تقرير جزئي قبل الإقفال</p></div><button onClick={() => void report.refetch()} disabled={report.isFetching} className="rounded-xl border px-4 py-2">تحديث التقرير</button></div>
    <p className="text-sm leading-6 text-slate-700">كل نتيجة مرتبطة بمصدرها. البيانات الناقصة تظهر «غير متحقق». هذا التقرير لا يعتمد قرارًا ولا ينفذ شراءً أو تحويلًا.</p>
    <div className="grid gap-3 md:grid-cols-3">{data.keyIndicators.map(k => <article key={k.key} className="rounded-xl bg-slate-50 p-4"><h3 className="font-bold">{k.label}</h3><p className="my-2 font-bold text-amber-800">غير متحقق</p><p className="text-xs leading-6">{k.reason}</p></article>)}</div>
    {data.finance.state !== "RESTRICTED" && <article className="rounded-xl border p-4"><h3 className="font-bold">نتيجة القيود المرحلة</h3><p className="mt-2 text-sm">{data.finance.reason}</p>{data.finance.state === "PROVISIONAL" && <div className="mt-3 flex flex-wrap gap-5"><p>الإيرادات المسجلة: {data.finance.revenue?.toLocaleString("ar-SA")}</p><p>المصروفات المسجلة: {data.finance.expenses?.toLocaleString("ar-SA")}</p><p>النتيجة المسجلة: {data.finance.postedResult?.toLocaleString("ar-SA")}</p><button className="underline" onClick={() => navigate("/accounting/reports")}>راجع القيود والتقرير المالي</button></div>}</article>}
    <div className="grid gap-3 md:grid-cols-2">{data.sections.filter(s => s.available).map(s => <article key={s.key} className="rounded-xl border p-4"><h3 className="font-bold">{s.title}</h3>{s.metrics.map(m => <button key={m.key} onClick={() => navigate(m.path)} className="mt-3 block w-full rounded-lg bg-slate-50 p-3 text-right"><span>{m.label}: {m.state === "UNAVAILABLE" ? "غير متحقق" : m.value}</span><span className="mt-1 block text-xs text-slate-500">المصدر: {m.source}</span></button>)}{s.gaps.map(g => <p key={g} className="mt-2 text-sm leading-6 text-slate-600">{g}</p>)}</article>)}</div>
    <p className="text-xs text-slate-500">آخر إعداد: {new Date(data.generatedAt).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh" })}. القراءات مجمعة وليست لقطة تحكيم مقفلة.</p>
  </section>;
}
