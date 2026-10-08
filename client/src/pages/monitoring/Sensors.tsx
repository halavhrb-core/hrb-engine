import { trpc } from "@/lib/trpc";

export default function Sensors() {
  const query = trpc.siteOperations.listDevices.useQuery({}, { retry: 1 });
  const sensors = (query.data ?? []).filter((row: any) => ["SENSOR", "IOT"].includes(String(row.deviceType)));

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">أجهزة الاستشعار</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          يعرض الحساسات والأجهزة الذكية المسجلة فعليًا في مواقع المؤسسة.
        </p>
      </header>

      {query.isLoading ? <p>جارٍ تحميل الأجهزة…</p> : null}
      {query.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر تحميل الأجهزة.
          <button className="mr-3 underline" onClick={() => query.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {!query.isLoading && !query.isError && sensors.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد أجهزة استشعار أو أجهزة ذكية مسجلة حتى الآن.
        </p>
      ) : null}

      <section className="grid gap-3 md:grid-cols-2">
        {sensors.map((row: any) => (
          <article key={row.id} className="rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-bold">{row.name}</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {row.siteName} · {row.manufacturer || "دون مصنع"} · {row.model || "دون موديل"}
                </p>
              </div>
              <span className="rounded-full border px-3 py-1 text-xs">
                {row.status === "UNKNOWN" ? "غير متحقق" : row.status === "STALE" ? "آخر اتصال قديم" : row.status}
              </span>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              آخر اتصال: {row.lastSeenAt ? new Date(row.lastSeenAt).toLocaleString("ar-SA") : "غير متحقق"}
            </p>
          </article>
        ))}
      </section>
    </main>
  );
}
