import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileClock,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

type MonitorGoal = "status" | "problems" | null;

const statusLabel: Record<string, string> = {
  RUNNING: "قيد التنفيذ",
  IN_PROGRESS: "قيد التنفيذ",
  VERIFYING: "قيد التحقق",
  WAITING_EXTERNAL: "بانتظار جهة خارجية",
  COMPLETED: "مكتمل",
  BLOCKED: "متوقف",
  NOT_STARTED: "لم يبدأ",
  FAILED: "فشل",
};

export default function PlatformMonitorPage() {
  const [goal, setGoal] = useState<MonitorGoal>(null);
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
          <p className="mt-2 text-sm text-red-700">لم تُعرض أرقام بديلة أو نتائج تقديرية.</p>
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

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="rounded-3xl bg-slate-950 p-6 text-white">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-blue-200">مالك منصة HRB</p>
              <h1 className="mt-2 text-2xl font-black">صحة المنصة</h1>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                اختر ما تريد معرفته. التفاصيل التقنية والأدلة التشغيلية تبقى في السجل الخلفي.
              </p>
            </div>
            <button
              type="button"
              onClick={() => status.refetch()}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 text-sm font-bold text-white"
            >
              <RefreshCw className={`h-4 w-4 ${status.isFetching ? "animate-spin" : ""}`} />
              تحديث
            </button>
          </div>
        </header>

        {goal === null ? (
          <section className="grid gap-4 sm:grid-cols-2" aria-label="خيارات صحة المنصة">
            <button
              type="button"
              onClick={() => setGoal("status")}
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <Activity className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">الحالة الآن</h2>
              <p className="mt-2 text-sm text-slate-600">ملخص قصير للجاهزية والعمل النشط.</p>
            </button>

            <button
              type="button"
              onClick={() => setGoal("problems")}
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">المشكلات المهمة</h2>
              <p className="mt-2 text-sm text-slate-600">اعرض العوائق التي تستحق انتباهك فقط.</p>
            </button>

            <Link
              to="/admin/readiness-overview"
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">فحص الجاهزية</h2>
              <p className="mt-2 text-sm text-slate-600">النتيجة المختصرة قبل النشر أو التغيير الحساس.</p>
            </Link>

            <Link
              to="/admin/activity-log"
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <FileClock className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">ما الذي تغيّر؟</h2>
              <p className="mt-2 text-sm text-slate-600">افتح سجل التغييرات عندما تحتاج التفاصيل.</p>
            </Link>
          </section>
        ) : null}

        {goal === "status" ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <button
              type="button"
              onClick={() => setGoal(null)}
              className="inline-flex items-center gap-2 text-sm font-bold text-blue-700"
            >
              <ArrowLeft className="h-4 w-4 rotate-180" />العودة
            </button>
            <h2 className="mt-5 text-xl font-black text-slate-950">الحالة الآن</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-blue-100 bg-blue-50 p-4">
                <p className="text-sm font-bold text-blue-800">الجاهزية المسجلة</p>
                <p className="mt-2 text-3xl font-black text-blue-950">{data.overall_progress_percent}٪</p>
              </div>
              <div className="rounded-2xl border border-slate-200 p-4">
                <p className="text-sm font-bold text-slate-600">أعمال جارية</p>
                <p className="mt-2 text-3xl font-black text-slate-950">{data.active.length}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 p-4">
                <p className="text-sm font-bold text-slate-600">عوائق</p>
                <p className="mt-2 text-3xl font-black text-slate-950">{data.blocked.length}</p>
              </div>
            </div>
            <p className="mt-4 text-xs leading-6 text-slate-500">
              هذه القيم من سجل المنصة؛ لا تعرض الواجهة تقديرات بديلة عند تعذر القياس.
            </p>
          </section>
        ) : null}

        {goal === "problems" ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <button
              type="button"
              onClick={() => setGoal(null)}
              className="inline-flex items-center gap-2 text-sm font-bold text-blue-700"
            >
              <ArrowLeft className="h-4 w-4 rotate-180" />العودة
            </button>
            <div className="mt-5 flex items-center justify-between gap-3">
              <h2 className="text-xl font-black text-slate-950">المشكلات المهمة</h2>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">{data.blocked.length}</span>
            </div>

            {data.blocked.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-blue-100 bg-blue-50 p-5">
                <div className="flex items-center gap-2 text-blue-900">
                  <CheckCircle2 className="h-5 w-5" />
                  <p className="font-black">لا توجد عوائق مسجلة الآن</p>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {data.blocked.slice(0, 5).map(item => (
                  <article key={item.task_id} className="rounded-2xl border border-slate-200 p-4">
                    <p className="font-black text-slate-950">{item.objective}</p>
                    <p className="mt-1 text-sm text-slate-600">{statusLabel[item.status] ?? "يحتاج مراجعة"}</p>
                    {(item.blockers?.length ?? 0) > 0 ? (
                      <p className="mt-2 text-sm leading-6 text-red-700">{item.blockers?.[0]}</p>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : null}
      </div>
    </main>
  );
}
