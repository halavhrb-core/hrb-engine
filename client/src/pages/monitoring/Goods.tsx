import { trpc } from "@/lib/trpc";

export default function Goods() {
  const query = trpc.monitoring.listColdChain.useQuery(undefined, { retry: 1 });
  const rows = query.data ?? [];

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">مراقبة البضائع</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          يعرض الشحنات التي لها ملف مراقبة حرارية فعلي وحساس مرتبط بها.
        </p>
      </header>

      {query.isLoading ? <p>جارٍ تحميل ملفات المراقبة…</p> : null}
      {query.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر تحميل مراقبة البضائع.
          <button className="mr-3 underline" onClick={() => query.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {!query.isLoading && !query.isError && rows.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد شحنات مرتبطة بمراقبة حرارية حتى الآن.
        </p>
      ) : null}

      <section className="space-y-3">
        {rows.map((row: any) => (
          <article key={row.id} className="rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-bold">الشحنة {row.tracking_number}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {row.origin || "غير محدد"} ← {row.destination || "غير محدد"}
                </p>
              </div>
              <span className="rounded-full border px-3 py-1 text-xs">{row.profile_status}</span>
            </div>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
              <span>أدنى حرارة: {row.min_temperature_c ?? "غير محددة"}</span>
              <span>أعلى حرارة: {row.max_temperature_c ?? "غير محددة"}</span>
              <span>الحساس: {row.sensor_reference || "غير مربوط"}</span>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
