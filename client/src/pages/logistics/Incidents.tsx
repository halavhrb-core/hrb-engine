import { useState } from "react";
import { trpc } from "@/lib/trpc";

const typeLabels: Record<string, string> = {
  accident: "حادث",
  damage: "تلف",
  loss: "فقد",
  theft: "سرقة",
  delay: "تأخير",
  breakdown: "عطل",
  weather: "طقس",
  other: "أخرى",
};

const severityLabels: Record<string, string> = {
  low: "منخفض",
  medium: "متوسط",
  high: "عالٍ",
  critical: "حرج",
};

export default function Incidents() {
  const [page, setPage] = useState(0);
  const query = trpc.dashboard.activeIncidents.useQuery({limit:100, offset:page*100}, { retry: 1 });

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">الحوادث والمخالفات</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          يعرض الحوادث المفتوحة المسجلة فعليًا للمؤسسة، ولا ينشئ بيانات تجريبية.
        </p>
      </header>

      {query.isLoading ? <p>جارٍ تحميل الحوادث…</p> : null}
      {query.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر تحميل سجل الحوادث.
          <button className="mr-3 underline" onClick={() => query.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {!query.isLoading && !query.isError && (query.data ?? []).length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد حوادث مفتوحة في هذه الصفحة.
        </p>
      ) : null}

      <nav className="flex gap-4" aria-label="صفحات السجلات"><button disabled={page===0 || query.isFetching} onClick={() => setPage(page-1)}>السابق</button><span>الصفحة {page+1}</span><button disabled={query.isFetching || (query.data?.length ?? 0)<100} onClick={() => setPage(page+1)}>التالي</button></nav>
      <section className="space-y-3">
        {(query.data ?? []).map((incident: any) => (
          <article key={incident.id} className="rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold">{incident.incidentNumber}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {typeLabels[incident.incidentType] ?? incident.incidentType} · {severityLabels[incident.severity] ?? incident.severity}
                </p>
              </div>
              <span className="rounded-full border px-3 py-1 text-xs font-bold">مفتوح</span>
            </div>
            <p className="mt-3 text-sm">{incident.description || "لا يوجد وصف إضافي."}</p>
            <div className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
              <span>الموقع: {incident.locationDescription || "غير محدد"}</span>
              <span>وقت الحادث: {incident.occurredAt ? new Date(incident.occurredAt).toLocaleString("ar-SA") : "غير محدد"}</span>
              <span>الخسارة التقديرية: {incident.estimatedLoss ? Number(incident.estimatedLoss).toLocaleString("ar-SA") + " ر.س" : "غير محددة"}</span>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
