import { trpc } from "@/lib/trpc";

export default function Sensors() {
  const query = trpc.siteOperations.listDevices.useQuery({}, { retry: 1 });
  const readings = trpc.evidenceOperations.liveSensors.useQuery({}, { retry: 1, refetchInterval: 15000 });
  const sensors = (query.data ?? []).filter((row: any) => ["SENSOR", "IOT"].includes(String(row.deviceType)));

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">أجهزة الاستشعار</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          يعرض الحساسات والأجهزة الذكية المسجلة فعليًا في مواقع المؤسسة.
        </p>
      </header>

      <section className="space-y-3" aria-label="القراءات المثبتة">
        <h2 className="font-bold">القراءات وعمر المعلومة</h2>
        {readings.isLoading ? <p>جارٍ التحقق من القراءات…</p> : null}
        {readings.isError ? <p role="alert">تعذر التحقق من القراءات. الحالة غير معروفة.</p> : null}
        {!readings.isLoading && !readings.isError && !readings.data?.length ?
          <p className="text-sm text-muted-foreground">لا توجد قراءات مرتبطة بدليل حتى الآن.</p> : null}
        {!readings.isError ? readings.data?.map(row => (
          <article key={`${row.deviceId}:${row.metric}`} className="rounded-xl border bg-card p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <strong>{row.assetRef} · {({temp_c:"الحرارة °م",rh_pct:"الرطوبة %",co2_ppm:"ثاني أكسيد الكربون ppm",weight_kg:"الوزن كجم"} as Record<string,string>)[row.metric]}</strong>
              <span>{row.freshness === "LIVE" ? "قراءة حديثة" : row.freshness === "STALE" ? "قراءة قديمة" : "غير معروف"}</span>
            </div>
            <p className="mt-2">{row.value === null ? "لا توجد قيمة حية موثوقة" : row.value}</p>
            {row.value === null && row.lastObservedValue !== null ? <p className="text-sm text-muted-foreground">آخر قيمة مسجلة: {row.lastObservedValue} — لا تمثل الوضع الحالي</p> : null}
            <p className="mt-2 text-xs text-muted-foreground">وقت الملاحظة: {row.observedAt ? new Date(row.observedAt).toLocaleString("ar-SA") : "غير متحقق"}</p>
            <p className="text-xs text-muted-foreground">مصدر الملاحظة: مستخدم موثق. توثيق اتصال الحساس الآلي لم يكتمل بعد.</p>
          </article>
        )) : null}
      </section>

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

