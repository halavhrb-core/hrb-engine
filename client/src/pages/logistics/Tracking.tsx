import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";

export default function Tracking() {
  const trips = trpc.trips.list.useQuery({ page: 1, limit: 50 }, { retry: 1 });
  const [tripId, setTripId] = useState("");

  useEffect(() => {
    if (!tripId && (trips.data?.data ?? []).length > 0) {
      setTripId(String(trips.data!.data[0].id));
    }
  }, [tripId, trips.data]);

  const tracking = trpc.trips.getTracking.useQuery(
    { tripId: Number(tripId || 0), limit: 200 },
    { enabled: Number(tripId) > 0, retry: 1, refetchInterval: 15000, refetchIntervalInBackground: false },
  );

  const points = tracking.data ?? [];
  const latest = points.length > 0 ? points[points.length - 1] : null;
  const selectedTrip = useMemo(
    () => (trips.data?.data ?? []).find((row: any) => String(row.id) === tripId),
    [tripId, trips.data],
  );

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">التتبع المباشر</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          يعرض أحدث 200 نقطة مسجلة للرحلة، ويحدّثها كل 15 ثانية أثناء فتح الصفحة. الخريطة المرئية تظهر بعد تفعيل خدمة الخرائط، أما سجل المواقع نفسه فهو متصل بالخادم الآن.
        </p>
      </header>

      <label className="block max-w-xl text-sm font-medium">
        الرحلة
        <select
          value={tripId}
          onChange={(event) => setTripId(event.target.value)}
          className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
        >
          {(trips.data?.data ?? []).length === 0 ? <option value="">لا توجد رحلات</option> : null}
          {(trips.data?.data ?? []).map((row: any) => (
            <option key={row.id} value={row.id}>
              {row.origin || "بداية غير محددة"} ← {row.destination || "وجهة غير محددة"} · {row.status}
            </option>
          ))}
        </select>
      </label>

      {trips.isLoading || tracking.isLoading ? <p>جارٍ تحميل بيانات التتبع…</p> : null}
      {trips.isError || tracking.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر تحميل بيانات التتبع.
        </div>
      ) : null}

      {!trips.isLoading && !trips.isError && (trips.data?.data ?? []).length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد رحلات مسجلة حتى الآن. أنشئ رحلة أولًا ثم ستظهر نقاط التتبع الخاصة بها هنا.
        </p>
      ) : null}

      {selectedTrip && latest ? (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">خط العرض</p>
            <p className="mt-2 font-bold">{latest.latitude}</p>
          </article>
          <article className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">خط الطول</p>
            <p className="mt-2 font-bold">{latest.longitude}</p>
          </article>
          <article className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">السرعة</p>
            <p className="mt-2 font-bold">{latest.speedKmh ? Number(latest.speedKmh).toLocaleString("ar-SA") + " كم/س" : "غير مسجلة"}</p>
          </article>
          <article className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">آخر تحديث</p>
            <p className="mt-2 font-bold">{latest.recordedAt ? new Date(latest.recordedAt).toLocaleString("ar-SA") : "غير مسجل"}</p>
          </article>
        </section>
      ) : null}

      {selectedTrip && !tracking.isLoading && !tracking.isError && points.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          الرحلة موجودة، لكن لم تصل لها أي نقطة موقع حتى الآن. عند ربط جهاز التتبع ستظهر النقاط هنا دون إدخال يدوي.
        </p>
      ) : null}

      {points.length > 0 ? (
        <section className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3 text-right">الوقت</th>
                <th className="p-3 text-right">خط العرض</th>
                <th className="p-3 text-right">خط الطول</th>
                <th className="p-3 text-right">السرعة</th>
                <th className="p-3 text-right">الاتجاه</th>
                <th className="p-3 text-right">المصدر</th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((row: any) => (
                <tr key={row.id} className="border-t">
                  <td className="p-3">{row.recordedAt ? new Date(row.recordedAt).toLocaleString("ar-SA") : "—"}</td>
                  <td className="p-3">{row.latitude}</td>
                  <td className="p-3">{row.longitude}</td>
                  <td className="p-3">{row.speedKmh ?? "—"}</td>
                  <td className="p-3">{row.headingDeg ?? "—"}</td>
                  <td className="p-3">{row.source ?? "غير محدد"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </main>
  );
}
