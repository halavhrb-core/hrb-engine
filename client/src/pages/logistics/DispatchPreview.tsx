import { useState, type FormEvent } from "react";
import type { DispatchJob } from "@shared/tripDispatch";
import { trpc } from "@/lib/trpc";

type Request = { jobs: DispatchJob[]; perKmHalala: number; perHourHalala: number };
const field = "block mt-1 min-h-10 w-full rounded-lg border bg-background p-2";
const money = new Intl.NumberFormat("ar-SA", { style: "currency", currency: "SAR" });
const clock = new Intl.DateTimeFormat("ar-SA-u-ca-gregory", {
  timeZone: "Asia/Riyadh", dateStyle: "short", timeStyle: "short",
});

export default function DispatchPreview() {
  const [count, setCount] = useState(1);
  const [request, setRequest] = useState<Request | null>(null);
  const preview = trpc.trips.previewDispatch.useQuery(
    request ?? { jobs: [], perKmHalala: 0, perHourHalala: 0 },
    { enabled: Boolean(request), retry: false, gcTime: 0, refetchOnWindowFocus: false },
  );
  function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const jobs = Array.from({ length: count }, (_, i) => ({
      startMs: Date.parse(String(data.get("time" + i)) + "+03:00"),
      durationMin: Number(data.get("minutes" + i)),
      distanceM: Math.round(Number(data.get("km" + i)) * 1000),
      payloadKg: Number(data.get("kg" + i)),
      vehicleType: data.get("type" + i) as DispatchJob["vehicleType"],
    }));
    const next = {
      jobs,
      perKmHalala: Math.round(Number(data.get("distanceRate")) * 100),
      perHourHalala: Math.round(Number(data.get("timeRate")) * 100),
    };
    if (request && JSON.stringify(request) === JSON.stringify(next)) void preview.refetch();
    else setRequest(next);
  }

  return (
    <details className="rounded-xl border bg-card p-4">
      <summary className="cursor-pointer font-bold">اقتراح توزيع الرحلات وتقدير التكلفة</summary>
      <p className="my-3 text-sm text-muted-foreground">
        نختار أصغر مركبة نشطة تكفي حمولتها مع سائق متاح، ونستبعد موارد الرحلات المفتوحة.
        يشمل التقدير المسافة والمدة بأسعارك. لا تُحجز موارد ولا يُحفظ الجدول.
        راجع نوع الهيكل وصلاحية الفحص ووقت الانتقال بين الرحلات قبل الاعتماد.
      </p>
      <form onSubmit={calculate} onChange={() => setRequest(null)} className="space-y-3 text-sm">
        <div className="grid gap-3 sm:grid-cols-2">
          <label>ريال لكل كم<input required className={field} name="distanceRate" type="number" min="0" max="10000" step="0.01" /></label>
          <label>ريال لكل ساعة<input required className={field} name="timeRate" type="number" min="0" max="10000" step="0.01" /></label>
        </div>
        {Array.from({ length: count }, (_, i) => (
          <fieldset key={i} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-5">
            <legend>رحلة {i + 1}</legend>
            <label>البداية بتوقيت الرياض<input required className={field} type="datetime-local" name={"time" + i} /></label>
            <label>المدة بالدقائق<input required className={field} type="number" name={"minutes" + i} min="1" max="43200" /></label>
            <label>المسافة بالكيلومتر<input required className={field} type="number" name={"km" + i} min="0.001" max="10000" step="0.001" /></label>
            <label>الحمولة بالكيلوغرام<input required className={field} type="number" name={"kg" + i} min="1" max="1000000" /></label>
            <label>نوع المركبة
              <select required className={field} name={"type" + i} defaultValue="">
                <option value="" disabled>اختر النوع المسجل</option>
                <option value="truck">شاحنة</option><option value="van">فان</option>
                <option value="pickup">بيك أب</option><option value="trailer">مقطورة</option>
              </select>
            </label>
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-lg border p-2" disabled={count >= 10}
            onClick={() => { setCount(count + 1); setRequest(null); }}>إضافة رحلة</button>
          <button type="button" className="rounded-lg border p-2" disabled={count <= 1}
            onClick={() => { setCount(count - 1); setRequest(null); }}>حذف آخر رحلة من المعاينة</button>
          <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-white" disabled={preview.isFetching}>
            {preview.isFetching ? "جارٍ الحساب…" : "احسب التوزيع"}
          </button>
        </div>
      </form>
      {request && preview.isError && <p role="alert" className="mt-3 text-red-700">{preview.error.message}</p>}
      {request && preview.fetchStatus === "paused" && <p role="status">توقف الحساب حتى عودة الاتصال.</p>}
      {request && preview.isSuccess && preview.fetchStatus === "idle" && !preview.isPlaceholderData && (
        <ol aria-live="polite" className="mt-4 divide-y">
          {preview.data.map(row => (
            <li key={row.index} className="py-2">
              <strong>رحلة {row.index + 1} · {money.format(row.estimatedHalala / 100)}</strong>
              <p>{clock.format(row.startMs)} حتى {clock.format(row.endMs)}</p>
              {row.vehicleId == null
                ? <p>لا يوجد إسناد مناسب. راجع التوافر والنوع والحمولة المسجلة.</p>
                : <p>رقم المركبة {row.vehicleId} · رقم السائق {row.driverId}</p>}
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
