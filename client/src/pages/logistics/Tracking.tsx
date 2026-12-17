import { useEffect, useMemo, useState } from "react";
import { GPS_FRESH_MS, splitTracking } from "@shared/tripTrackingPolicy";
import { trpc } from "@/lib/trpc";

export default function Tracking() {
  const trips = trpc.trips.list.useQuery({ page: 1, limit: 50 }, { retry: 1, refetchInterval: 15000, refetchIntervalInBackground: false });
  const [tripId, setTripId] = useState("");

  useEffect(() => {
    if (trips.data && !trips.data.data.some(row => String(row.id) === tripId)) {
      setTripId(String(trips.data.data[0]?.id ?? ""));
    }
  }, [tripId, trips.data]);

  const tracking = trpc.trips.getTracking.useQuery(
    { tripId: Number(tripId || 0), limit: 200 },
    { enabled: Number(tripId) > 0, retry: 1, refetchInterval: 15000, refetchIntervalInBackground: false },
  );

  const selectedTrip = useMemo(
    () => (trips.data?.data ?? []).find((row) => String(row.id) === tripId),
    [tripId, trips.data],
  );

  const [, setTick] = useState(0);
  const nowMs = Date.now();
  const visible = Boolean(selectedTrip) && !trips.isError && !tracking.isError
    && !trips.isPlaceholderData && !tracking.isPlaceholderData;
  const online = tracking.fetchStatus !== "paused" && trips.fetchStatus !== "paused"
    && (typeof navigator === "undefined" || navigator.onLine !== false);
  const active = selectedTrip?.status === "in_progress" || selectedTrip?.status === "active";
  const { recent: latest, history } = splitTracking(
    visible ? tracking.data ?? [] : [], Number(tripId), nowMs,
    tracking.dataUpdatedAt, online && active,
  );
  const expiry = latest?.liveUntilMs;

  useEffect(() => {
    const refresh = () => setTick(value => value + 1);
    const timer = expiry ? window.setTimeout(refresh, Math.max(0, expiry - Date.now())) : undefined;
    window.addEventListener("offline", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("offline", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [expiry]);

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">تتبع الرحلات</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          تظهر أحدث قراءة جهاز أو بوابة لرحلة جارية إذا كان عمرها أقل من {GPS_FRESH_MS / 1000} ثانية. نطلب آخر 200 نقطة كل 15 ثانية أثناء فتح الصفحة. القراءة لا تثبت موقع المركبة الآن.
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
          {(trips.data?.data ?? []).map((row) => (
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

      {visible && !online ? (
        <p role="status" className="rounded-lg border p-3">التحديث متوقف. تُعرض القراءات المحفوظة في السجل فقط.</p>
      ) : null}
      {visible && !latest && history.length > 0 && online ? (
        <p role="status" className="rounded-lg border p-3">لا توجد قراءة حية مستوفية للشروط. راجع سجل المواقع أدناه.</p>
      ) : null}

      {latest ? (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="col-span-full font-bold">آخر قراءة حية بحسب وقت الرصد</h2>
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
            <p className="mt-2 font-bold">{latest.speedKmh != null ? Number(latest.speedKmh).toLocaleString("ar-SA") + " كم/س" : "غير مسجلة"}</p>
          </article>
          <article className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">وقت الرصد</p>
            <p className="mt-2 font-bold">{latest.recordedAt ? new Date(latest.recordedAt).toLocaleString("ar-SA") : "غير مسجل"}</p>
          </article>
        </section>
      ) : null}

      {visible && online && tracking.isSuccess && !latest && history.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد نقاط موقع مسجلة لهذه الرحلة.
        </p>
      ) : null}

      {history.length > 0 ? (
        <section className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[760px] text-sm">
            <caption className="p-3 text-right font-bold">سجل المواقع السابقة، الأحدث أولًا</caption>
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3 text-right">الرصد أو الإدخال</th>
                <th className="p-3 text-right">خط العرض</th>
                <th className="p-3 text-right">خط الطول</th>
                <th className="p-3 text-right">وصول القراءة</th>
                <th className="p-3 text-right">السرعة</th>
                <th className="p-3 text-right">الاتجاه</th>
                <th className="p-3 text-right">المصدر</th>
              </tr>
            </thead>
            <tbody>
              {history.map((row) => (
                <tr key={row.id} className="border-t">
                  <td className="p-3">{row.recordedAt ? new Date(row.recordedAt).toLocaleString("ar-SA") : "—"}</td>
                  <td className="p-3">{row.latitude}</td>
                  <td className="p-3">{row.longitude}</td>
                  <td className="p-3">{row.createdAt ? new Date(row.createdAt).toLocaleString("ar-SA") : "—"}</td>
                  <td className="p-3">{row.speedKmh ?? "—"}</td>
                  <td className="p-3">{row.headingDeg ?? "—"}</td>
                  <td className="p-3">{({ device: "جهاز", gateway: "بوابة", estimated: "تقدير", manual: "إدخال يدوي" })[row.source] ?? "غير محدد"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </main>
  );
}
