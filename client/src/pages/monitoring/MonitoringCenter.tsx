import { Activity, AlertTriangle, Camera, CheckCircle2, MapPin, Plug, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";

export default function MonitoringCenter() {
  const navigate = useNavigate();
  const sites = trpc.siteOperations.listSites.useQuery(undefined, { retry: 1 });
  const devices = trpc.siteOperations.listDevices.useQuery({}, { retry: 1 });
  const alerts = trpc.operationalAlerts.list.useQuery({ state: "OPEN", limit: 100 }, { retry: 1 });
  const utils = trpc.useUtils();
  const reconcile = trpc.operationalAlerts.reconcile.useMutation({
    onSuccess: async () => {
      await utils.operationalAlerts.list.invalidate();
      await utils.siteOperations.listDevices.invalidate();
    },
  });

  const rows = devices.data ?? [];
  const verified = rows.filter(device => device.status !== "UNKNOWN" && device.status !== "STALE").length;
  const stale = rows.filter(device => device.status === "STALE").length;
  const unverified = rows.filter(device => device.status === "UNKNOWN").length;
  const cameraCount = rows.filter(device => ["IP_CAMERA", "ANALOG_CAMERA", "DVR", "NVR"].includes(device.deviceType)).length;
  const loading = sites.isLoading || devices.isLoading || alerts.isLoading;
  const failed = sites.isError || devices.isError || alerts.isError;

  if (loading) {
    return <main className="p-6" dir="rtl"><p>جارٍ قراءة حالة المصنع والأجهزة…</p></main>;
  }

  if (failed) {
    return (
      <main className="mx-auto max-w-5xl p-6" dir="rtl">
        <section className="rounded-2xl border border-red-200 bg-red-50 p-5">
          <h1 className="font-black text-red-950">تعذر قراءة مركز المراقبة</h1>
          <p className="mt-2 text-sm text-red-800">لا تعرض HRB حالة افتراضية عند تعذر الوصول للمصدر.</p>
          <button type="button" onClick={() => { void sites.refetch(); void devices.refetch(); void alerts.refetch(); }} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white">إعادة الفحص</button>
        </section>
      </main>
    );
  }

  if ((sites.data?.length ?? 0) === 0) {
    return (
      <main className="mx-auto max-w-5xl p-6" dir="rtl">
        <section className="rounded-3xl border border-amber-200 bg-amber-50 p-6">
          <MapPin className="h-7 w-7 text-amber-700" />
          <h1 className="mt-3 text-xl font-black text-amber-950">أضف موقع المصنع أولاً</h1>
          <p className="mt-2 text-sm leading-6 text-amber-900">المراقبة تحتاج موقعاً حقيقياً لربط الأجهزة والكاميرات والتنبيهات به.</p>
          <button type="button" onClick={() => navigate("/locations/branches")} className="mt-4 rounded-xl bg-amber-700 px-4 py-2 text-sm font-bold text-white">فتح إعداد مواقع المصنع</button>
        </section>
      </main>
    );
  }

  if (rows.length === 0) {
    return (
      <main className="mx-auto max-w-5xl p-6" dir="rtl">
        <section className="rounded-3xl border border-blue-200 bg-blue-50 p-6">
          <Camera className="h-7 w-7 text-blue-700" />
          <h1 className="mt-3 text-xl font-black text-blue-950">الموقع موجود — بقي ربط الأجهزة</h1>
          <p className="mt-2 text-sm leading-6 text-blue-900">لن تظهر غرفة مراقبة وهمية. سجّل DVR/NVR/الكاميرات أو الحساسات ثم أكمل الموصل المعتمد.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => navigate("/monitoring/cameras")} className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white">فتح الأجهزة والكاميرات</button>
            <button type="button" onClick={() => navigate("/integrations")} className="rounded-xl border border-blue-300 bg-white px-4 py-2 text-sm font-bold text-blue-900">فتح مركز الربط</button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 md:p-6" dir="rtl">
      <header className="rounded-3xl bg-slate-950 p-6 text-white">
        <div className="flex items-center gap-3"><Activity className="h-7 w-7 text-blue-300" /><div><p className="text-xs font-bold text-blue-300">محرك المراقبة</p><h1 className="mt-1 text-2xl font-black">حالة أجهزة المصنع</h1></div></div>
        <p className="mt-3 text-sm leading-7 text-slate-200">الأرقام أدناه من سجل الأجهزة والتنبيهات الفعلي للمؤسسة، وليست بطاقات تجريبية.</p>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <article className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">المواقع</p><p className="mt-1 text-2xl font-black">{sites.data?.length ?? 0}</p></article>
        <article className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">الأجهزة</p><p className="mt-1 text-2xl font-black">{rows.length}</p></article>
        <article className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">كاميرات / مسجلات</p><p className="mt-1 text-2xl font-black">{cameraCount}</p></article>
        <article className="rounded-2xl border bg-emerald-50 p-4"><p className="text-xs text-emerald-700">متحقق</p><p className="mt-1 text-2xl font-black text-emerald-950">{verified}</p></article>
        <article className="rounded-2xl border bg-amber-50 p-4"><p className="text-xs text-amber-700">يحتاج ربط/فحص</p><p className="mt-1 text-2xl font-black text-amber-950">{stale + unverified}</p></article>
      </section>

      {(stale + unverified) > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <div className="flex items-start gap-3"><AlertTriangle className="mt-0.5 h-5 w-5 text-amber-700" /><div><h2 className="font-black text-amber-950">هناك أجهزة لم يثبت اتصالها الحالي</h2><p className="mt-1 text-sm text-amber-900">لا تُعرض Online قبل نبضة أو تحقق حقيقي من الموصل.</p></div></div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => navigate("/monitoring/cameras")} className="rounded-xl bg-amber-700 px-4 py-2 text-sm font-bold text-white">مراجعة الأجهزة</button>
            <button type="button" onClick={() => navigate("/integrations")} className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-white px-4 py-2 text-sm font-bold text-amber-950"><Plug className="h-4 w-4" />إكمال الربط</button>
          </div>
        </section>
      )}

      <section className="rounded-2xl border bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-black">التنبيهات المفتوحة</h2><p className="mt-1 text-xs text-slate-500">من الكاميرات والأجهزة والمخزون والمسح والحضور.</p></div><button type="button" disabled={reconcile.isPending} onClick={() => reconcile.mutate()} className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold"><RefreshCw className="h-4 w-4" />تحديث من المصادر</button></div>
        {(alerts.data?.length ?? 0) === 0 ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900"><CheckCircle2 className="h-5 w-5" />لا توجد تنبيهات مفتوحة من المصادر الحالية.</div>
        ) : (
          <div className="mt-4 space-y-2">{(alerts.data ?? []).slice(0,8).map((alert:any) => <article key={alert.alertId} className="rounded-xl border p-3"><p className="font-bold">{alert.title}</p><p className="mt-1 text-xs text-slate-600">{alert.detail}</p></article>)}</div>
        )}
        <button type="button" onClick={() => navigate("/alerts")} className="mt-4 rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white">فتح مركز التنبيهات الكامل</button>
      </section>
    </main>
  );
}
