import { ledgerArabic } from "@/lib/ledgerArabic";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Layers,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

type CommandGoal = "decisions" | null;

export default function CommandCenter() {
  const [goal, setGoal] = useState<CommandGoal>(null);
  const monitor = trpc.platformMonitor.status.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  if (monitor.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50" dir="rtl">
        <RefreshCw className="h-8 w-8 animate-spin text-blue-700" />
      </div>
    );
  }

  if (monitor.isError || !monitor.data) {
    return (
      <main className="min-h-screen bg-slate-50 p-6" dir="rtl">
        <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="font-black text-red-900">تعذر تجهيز القرارات الآن</h1>
          <p className="mt-2 text-sm text-red-700">لم تُنشأ قرارات أو أرقام بديلة.</p>
          <button
            type="button"
            onClick={() => monitor.refetch()}
            className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white"
          >
            إعادة المحاولة
          </button>
        </div>
      </main>
    );
  }

  const blocked = monitor.data.blocked;

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="rounded-3xl bg-slate-950 p-6 text-white">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-blue-200">مالك منصة HRB</p>
              <h1 className="mt-2 text-2xl font-black">القرارات العاجلة</h1>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                تعرض HRB ما يحتاج قرارك فقط. التنفيذ والأدلة التقنية تبقى خلف الكواليس.
              </p>
              <Link to="/admin/platform-monitor" className="mt-2 inline-flex min-h-11 items-center font-semibold text-blue-200 underline">
                فحص التشغيل الآن
              </Link>
            </div>
            <button
              type="button"
              onClick={() => monitor.refetch()}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 text-sm font-bold text-white"
            >
              <RefreshCw className={`h-4 w-4 ${monitor.isFetching ? "animate-spin" : ""}`} />
              تحديث
            </button>
          </div>
        </header>

        {goal === null ? (
          <section className="grid gap-4 sm:grid-cols-2" aria-label="خيارات القرارات">
            <button
              type="button"
              onClick={() => setGoal("decisions")}
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">ما يحتاج قرارك</h2>
              <p className="mt-2 text-sm text-slate-600">
                {blocked.length === 0 ? "لا توجد عوائق مسجلة الآن." : `${blocked.length} مهمة مسجلة تحمل ملاحظة.`}
              </p>
            </button>

            <Link
              to="/admin/tenants"
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <Building2 className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">المؤسسات</h2>
              <p className="mt-2 text-sm text-slate-600">إدارة حساب أو نطاق مؤسسة عند الحاجة.</p>
            </Link>

            <Link
              to="/subscriptions-vault"
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <Layers className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">خزينة الاشتراكات</h2>
              <p className="mt-2 text-sm text-slate-600">التزام شهري وفحص قراءة فقط لمزوّدي الخدمة والنطاقات.</p>
            </Link>

            <Link
              to="/admin/subscription-control"
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <Layers className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">الاشتراكات</h2>
              <p className="mt-2 text-sm text-slate-600">راجع الخدمة أو الحزمة فقط عندما تحتاج تغييرًا.</p>
            </Link>

            <Link
              to="/admin/readiness-overview"
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">الجاهزية</h2>
              <p className="mt-2 text-sm text-slate-600">مراجعة سجل المهام وأدلة التنفيذ.</p>
            </Link>
          </section>
        ) : null}

        {goal === "decisions" ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <button
              type="button"
              onClick={() => setGoal(null)}
              className="inline-flex items-center gap-2 text-sm font-bold text-blue-700"
            >
              <ArrowLeft className="h-4 w-4 rotate-180" />العودة
            </button>

            <div className="mt-5 flex items-center justify-between gap-3">
              <h2 className="text-xl font-black text-slate-950">ما يحتاج قرارك</h2>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">{blocked.length}</span>
            </div>

            {blocked.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-blue-100 bg-blue-50 p-5">
                <div className="flex items-center gap-2 text-blue-900">
                  <CheckCircle2 className="h-5 w-5" />
                  <p className="font-black">لا توجد عوائق تحتاج قرارك الآن</p>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {blocked.slice(0, 5).map((item, index) => (
                  <article dir="rtl" key={item.task_id + ":" + index} className="rounded-2xl border border-slate-200 p-4">
                    <p dir="auto" className="break-words font-black text-slate-950">{ledgerArabic(item.objective)}</p>
                    {(item.blockers?.length ?? 0) > 0 ? (
                      <p className="mt-2 text-sm leading-6 text-red-700">{ledgerArabic(item.blockers[0])}</p>
                    ) : null}
                    <Link
                      to={item.task_id ? "/admin/readiness-overview?task=" + encodeURIComponent(item.task_id) : "/admin/readiness-overview"}
                      className="mt-3 inline-flex text-sm font-bold text-blue-700"
                    >
                      عرض تفاصيل المهمة
                    </Link>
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
