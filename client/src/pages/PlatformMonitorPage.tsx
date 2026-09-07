import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { trpc } from "@/lib/trpc";

export default function PlatformMonitorPage() {
  const status = trpc.platformMonitor.status.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const data = status.data;

  if (status.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50" dir="rtl">
        <RefreshCw className="h-8 w-8 animate-spin text-blue-700" />
      </div>
    );
  }

  if (status.isError || !data) {
    return (
      <main className="min-h-screen bg-slate-50 p-6" dir="rtl">
        <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="font-black text-red-900">تعذر قياس حالة المنصة</h1>
          <p className="mt-2 text-sm text-red-700">لم تُعرض نسبة أو نتيجة بديلة.</p>
          <button
            type="button"
            onClick={() => status.refetch()}
            className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white"
          >
            إعادة المحاولة
          </button>
        </div>
      </main>
    );
  }

  const firstBlocked = data.blocked[0] ?? null;
  const firstActive = data.active[0] ?? null;
  const primary = firstBlocked ?? firstActive;

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-3xl space-y-5">
        <header className="rounded-3xl bg-slate-950 p-6 text-white">
          <p className="text-xs font-bold text-blue-200">مالك منصة HRB</p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-black">صحة المنصة</h1>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                نتيجة واحدة من سجل التنفيذ الفعلي، بلا مربعات جانبية أو تقديرات منفصلة.
              </p>
            </div>
            <button
              type="button"
              onClick={() => status.refetch()}
              disabled={status.isFetching}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${status.isFetching ? "animate-spin" : ""}`} />
              {status.isFetching ? "جارٍ التحديث" : "تحديث الآن"}
            </button>
          </div>
        </header>

        <section className="rounded-3xl border border-blue-100 bg-white p-6 shadow-sm" aria-label="نتيجة فحص المنصة">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-sm font-bold text-slate-600">نسبة اكتمال سجل التنفيذ</p>
              <p className="mt-2 text-5xl font-black tracking-tight text-blue-700">{data.overall_progress_percent}٪</p>
              <p className="mt-2 max-w-xl text-xs leading-6 text-slate-500">
                هذه النسبة تعني مقدار التقدم المسجل في مهام التنفيذ فقط؛ وليست نسبة تقديرية لصحة الخادم أو قاعدة البيانات.
              </p>
            </div>
            <div className="rounded-2xl bg-blue-50 px-4 py-3 text-sm text-blue-950">
              <p><span className="font-black">{data.active.length}</span> جارٍ</p>
              <p className="mt-1"><span className="font-black">{data.blocked.length}</span> عائق</p>
            </div>
          </div>

          <div className="mt-5 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
            <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${Math.max(0, Math.min(100, data.overall_progress_percent))}%` }} />
          </div>

          <div className="mt-6 border-t border-slate-100 pt-5">
            {primary ? (
              <div className="flex items-start gap-3">
                {firstBlocked ? (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                ) : (
                  <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-500">{firstBlocked ? "أول عائق يحتاج الانتباه" : "أول عمل جارٍ"}</p>
                  <p className="mt-1 font-black text-slate-950">{primary.objective}</p>
                  {firstBlocked && (firstBlocked.blockers?.length ?? 0) > 0 ? (
                    <p className="mt-2 text-sm leading-6 text-red-700">{firstBlocked.blockers?.[0]}</p>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-blue-900">
                <CheckCircle2 className="h-5 w-5" />
                <p className="font-black">لا توجد أعمال جارية أو عوائق مسجلة الآن.</p>
              </div>
            )}
          </div>

          {(data.active.length > 1 || data.blocked.length > 1) ? (
            <Link to="/admin/readiness-overview" className="mt-5 inline-flex text-sm font-bold text-blue-700 hover:underline">
              فتح السجل الكامل عند الحاجة
            </Link>
          ) : null}
        </section>
      </div>
    </main>
  );
}
