import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import Branches from "./Branches";

function measurementLabel(zone: { measurementState: string; areaM2: number | null; measurementSource: string | null }) {
  if (zone.measurementState === "MEASURED") {
    return `مقاس مؤكد: ${zone.areaM2} م² (${zone.measurementSource ?? "مصدر موثق"})`;
  }
  if (zone.measurementState === "ESTIMATED") return `تقدير غير نهائي: ${zone.areaM2} م²`;
  return "غير مقاس";
}

function visibilityLabel(state: string, coverage: number) {
  if (state === "VERIFIED") return "مرئي ومراجع";
  if (state === "PARTIAL") return `مرئي جزئيًا (${coverage}%)`;
  return "غير مرئي/لا توجد تغطية مثبتة";
}

export default function LocationsDashboard() {
  const nav = useNavigate();
  const map = trpc.siteOperations.siteMap.useQuery();

  return (
    <div dir="rtl">
      <Branches />
      <section className="mx-auto max-w-5xl space-y-5 px-6 pb-10" aria-labelledby="local-site-map-title">
        <div className="rounded-xl border bg-muted/30 p-4">
          <h2 id="local-site-map-title" className="text-2xl font-bold">المخطط المحلي للمواقع</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            مخطط تشغيلي حسب الأدوار والمناطق من آخر جلسة تصوير مربوطة بالموقع. ليس مخططًا هندسيًا على مقياس رسم، ولا يعتمد على خرائط Google.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            القياس المؤكد منفصل عن التقدير، والمنطقة غير المصورة لا تُعرض كمرئية. الأجهزة أدناه من سجل المؤسسة الفعلي فقط.
          </p>
        </div>

        {map.isLoading && <p>جارٍ بناء المخطط المحلي…</p>}
        {map.isError && <p role="alert" className="text-red-700">تعذر قراءة المخطط: {map.error.message}</p>}
        {map.data?.length === 0 && <p>لا توجد مواقع نشطة لبناء مخطط.</p>}

        {map.data?.map(site => (
          <article key={site.id} className="space-y-4 rounded-xl border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold">{site.name}</h3>
                <p className="text-sm text-muted-foreground">{site.address || "العنوان غير مكتمل"}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="rounded border px-3 py-2" onClick={() => nav("/smart-capture?siteId=" + site.id)}>استكمال تصوير الموقع</button>
                <button className="rounded border px-3 py-2" onClick={() => nav("/monitoring/cameras?siteId=" + site.id)}>الأجهزة والكاميرات</button>
              </div>
            </div>

            {!site.session ? (
              <p className="rounded border border-dashed p-3">لا توجد جلسة تصوير مربوطة بهذا الموقع؛ لم يُنشأ مخطط افتراضي.</p>
            ) : (
              <>
                <p className="text-sm">آخر جلسة: {site.session.title} · الجاهزية {site.session.readinessPercent}% · {site.session.status}</p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                  <p className="rounded bg-muted p-3">المناطق: {site.summary.zoneCount}</p>
                  <p className="rounded bg-muted p-3">مقاسة/مقدرة/غير مقاسة: {site.summary.measuredZones}/{site.summary.estimatedZones}/{site.summary.notMeasuredZones}</p>
                  <p className="rounded bg-muted p-3">مرئية/جزئية/غير مرئية: {site.summary.verifiedVisibleZones}/{site.summary.partialVisibleZones}/{site.summary.notVisibleZones}</p>
                  <p className="rounded bg-muted p-3">نقاط عمياء: {site.summary.blindSpotCount}</p>
                  <p className="rounded bg-muted p-3">أجهزة موضوعة/غير موضوعة: {site.summary.mappedDeviceCount}/{site.summary.unmappedDeviceCount}</p>
                </div>

                {site.floors.length === 0 ? (
                  <p className="rounded border border-dashed p-3">الجلسة موجودة، لكن لا توجد مناطق مؤكدة لعرضها.</p>
                ) : site.floors.map(floor => (
                  <section key={floor.floorNo} className="space-y-3 rounded-lg border p-3">
                    <h4 className="font-bold">الدور {floor.floorNo}</h4>
                    <div className="grid gap-3 md:grid-cols-2">
                      {floor.zones.map(zone => (
                        <div key={zone.zoneId} className="space-y-2 rounded-lg border bg-background p-3">
                          <h5 className="font-semibold">{zone.nameAr}</h5>
                          <p className="text-sm">النوع: {zone.zoneType}</p>
                          <p className="text-sm">{measurementLabel(zone)}</p>
                          <p className="text-sm">{visibilityLabel(zone.visibilityState, zone.coveragePercent)}</p>
                          <div className="text-sm">
                            <strong>المداخل والمخارج:</strong>{" "}
                            {zone.accessPoints.length === 0
                              ? "غير موثقة"
                              : zone.accessPoints.map(point => `${point.labelAr} (${point.evidenceState === "VERIFIED" ? "موثق" : "غير متحقق"})`).join("، ")}
                          </div>
                          <div className="text-sm">
                            <strong>الكاميرات والنقاط العمياء:</strong>{" "}
                            {zone.cameraFindings.length === 0
                              ? "لا توجد نتيجة مسجلة"
                              : zone.cameraFindings.map(finding => `${finding.labelAr} — ${finding.findingType}`).join("، ")}
                          </div>
                          <div className="text-sm">
                            <strong>أجهزة هذه المنطقة:</strong>{" "}
                            {zone.devices.length === 0
                              ? "لا يوجد جهاز مربوط بهذه المنطقة"
                              : zone.devices.map(device => `${device.name} (${device.status})`).join("، ")}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
              </>
            )}

            <section className="rounded-lg border p-3">
              <h4 className="font-bold">أجهزة غير موضوعة على المخطط الحالي</h4>
              {site.unmappedDevices.length === 0 ? (
                <p className="text-sm">كل أجهزة الموقع المربوطة بمنطقة تظهر في موضعها أعلاه.</p>
              ) : (
                <ul className="mt-2 list-inside list-disc text-sm">
                  {site.unmappedDevices.map(device => (
                    <li key={device.id}>{device.name} · {device.deviceType} · {device.connectionMethod} · {device.status}</li>
                  ))}
                </ul>
              )}
            </section>
          </article>
        ))}
      </section>
    </div>
  );
}

