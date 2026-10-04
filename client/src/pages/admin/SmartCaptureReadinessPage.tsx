import { Camera, CheckCircle2, RefreshCw, Server, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { trpc } from "@/lib/trpc";

function StatusRow({ ok, title, detail }: { ok: boolean; title: string; detail: string }) {
  const Icon = ok ? CheckCircle2 : TriangleAlert;
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${ok ? "bg-blue-50 text-blue-700" : "bg-amber-50 text-amber-700"}`}>
        <Icon className="h-5 w-5" />
      </span>
      <div>
        <p className="font-bold text-slate-950">{title}</p>
        <p className="mt-1 text-sm leading-6 text-slate-600">{detail}</p>
      </div>
    </div>
  );
}

export default function SmartCaptureReadinessPage() {
  const readiness = trpc.smartCapture.platformReadiness.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: false,
  });

  if (readiness.isLoading) {
    return <main className="p-8 text-center text-sm text-slate-500" dir="rtl">جارٍ فحص المسح الذكي على المنصة…</main>;
  }

  if (readiness.isError || !readiness.data) {
    return (
      <main className="p-6" dir="rtl">
        <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="font-black text-red-900">تعذر فحص المسح الذكي</h1>
          <p className="mt-2 text-sm text-red-700">لم يتم اعتبار الخدمة جاهزة تلقائياً. أعد الفحص من الخادم.</p>
          <button type="button" onClick={() => readiness.refetch()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white">
            <RefreshCw className="h-4 w-4" />إعادة الفحص
          </button>
        </div>
      </main>
    );
  }

  const data = readiness.data;
  const providerComplete = data.activeTenants > 0 && data.tenantsWithVisionProvider >= data.activeTenants;

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="rounded-3xl bg-slate-950 p-6 text-white">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-blue-600/20 text-blue-200"><Camera className="h-6 w-6" /></span>
              <div>
                <p className="text-xs font-bold text-blue-200">فحص مالك المنصة</p>
                <h1 className="mt-1 text-2xl font-black">جاهزية المسح الذكي</h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">المسح الذكي خدمة أساسية عامة في HRB، بينما حفظ الصور والتحليل يبقيان معزولين لكل مؤسسة وبوابتها النظامية.</p>
              </div>
            </div>
            <button type="button" onClick={() => readiness.refetch()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-4 text-sm font-bold">
              <RefreshCw className={readiness.isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} />فحص الآن
            </button>
          </div>
        </header>

        <section className="grid gap-4 md:grid-cols-2">
          <StatusRow
            ok={data.coreFeatureEnabled}
            title="المسح الذكي ضمن نواة المنصة"
            detail="المسار العام موجود لكل مؤسسة؛ نوع الموقع والخيارات تتقيد بنشاط المؤسسة وحزمتها."
          />
          <StatusRow
            ok={data.storageConfigured}
            title="تخزين الصور"
            detail={data.storageConfigured ? "إعدادات التخزين المطلوبة موجودة على الخادم." : `ناقص: ${data.missingStorage.join(", ")}`}
          />
          <StatusRow
            ok={data.externalProcessingEnabled}
            title="التحليل الخارجي"
            detail={data.externalProcessingEnabled ? "بوابة معالجة الصور الخارجية مفعلة على المنصة." : "بوابة معالجة الصور الخارجية غير مفعلة؛ التصوير لا يعني أن التحليل سيعمل."}
          />
          <StatusRow
            ok={providerComplete}
            title="تغطية مزود التحليل للمؤسسات"
            detail={`${data.tenantsWithVisionProvider} من ${data.activeTenants} مؤسسة نشطة لديها مزود تحليل صور مهيأ. التغطية ${data.providerCoveragePercent}%.`}
          />
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-blue-700" />
            <h2 className="font-black text-slate-950">دليل التشغيل الحقيقي</h2>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">جلسات المسح</p><p className="mt-1 text-2xl font-black text-slate-950">{data.totalSessions}</p></div>
            <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">اكتملت بالتحليل</p><p className="mt-1 text-2xl font-black text-slate-950">{data.completedSessions}</p></div>
            <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs text-slate-500">فشل تحليلها</p><p className="mt-1 text-2xl font-black text-slate-950">{data.failedSessions}</p></div>
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-600">
            {data.lastSessionAt ? `آخر تحديث لجلسة مسح: ${new Date(data.lastSessionAt).toLocaleString("ar-SA")}.` : "لا توجد جلسة مسح حقيقية مسجلة بعد."}
          </p>
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          <Link to="/settings/ai-providers" className="flex min-h-16 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 font-bold text-slate-900">
            <Server className="h-5 w-5 text-blue-700" />إدارة مزودي تحليل الصور
          </Link>
          <Link to="/admin/tenants" className="flex min-h-16 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 font-bold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-blue-700" />مراجعة المؤسسات والحزم
          </Link>
        </section>
      </div>
    </main>
  );
}
