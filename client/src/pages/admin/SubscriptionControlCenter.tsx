import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  Layers,
  Loader2,
  PackageCheck,
  ShieldCheck,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

type SubscriptionClass = "CORE" | "SPECIALIST" | "TRIAL" | "RECOVERY" | "PUBLIC_FREE";
type Goal = "services" | "protection" | null;

const CLASS_LABELS: ReadonlyArray<{ id: SubscriptionClass; label: string }> = [
  { id: "CORE", label: "أساسية" },
  { id: "SPECIALIST", label: "متخصصة" },
  { id: "TRIAL", label: "تجريبية" },
  { id: "RECOVERY", label: "عند الحاجة" },
  { id: "PUBLIC_FREE", label: "مجانية" },
];

export default function SubscriptionControlCenter() {
  const query = trpc.subscriptionControl.overview.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [goal, setGoal] = useState<Goal>(null);
  const [subscriptionClass, setSubscriptionClass] = useState<SubscriptionClass | null>(null);
  const [page, setPage] = useState(0);

  const services = useMemo(() => {
    if (!query.data || !subscriptionClass) return [];
    return query.data.subscriptions.filter(item => item.operatingClass === subscriptionClass);
  }, [query.data, subscriptionClass]);
  const pageCount = Math.max(1, Math.ceil(services.length / 5));
  const visibleServices = services.slice(page * 5, page * 5 + 5);

  if (query.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50" dir="rtl">
        <Loader2 className="h-8 w-8 animate-spin text-blue-700" />
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="min-h-screen bg-slate-50 p-6" dir="rtl">
        <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="font-black text-red-900">تعذر فتح الاشتراكات</h1>
          <p className="mt-2 text-sm text-red-700">لم يتم تنفيذ أي تغيير. يتطلب هذا المسار هوية مالك المنصة.</p>
          <button
            type="button"
            onClick={() => query.refetch()}
            className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  const data = query.data;

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="rounded-3xl bg-slate-950 p-6 text-white">
          <p className="text-xs font-bold text-blue-200">مالك منصة HRB</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-black">الاشتراكات والخدمات</h1>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                اختر هدفًا واحدًا. التفاصيل التقنية والأتمتة تبقى خلف الكواليس.
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 px-4 py-3 text-center">
              <p className="text-2xl font-black">{data.summary.total}</p>
              <p className="text-xs text-slate-300">خدمة مسجلة</p>
            </div>
          </div>
        </header>

        {goal === null ? (
          <section className="grid gap-4 sm:grid-cols-2" aria-label="أهداف الاشتراكات">
            <button
              type="button"
              onClick={() => setGoal("services")}
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <PackageCheck className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">الخدمات الحالية</h2>
              <p className="mt-2 text-sm text-slate-600">اعرض الخدمات حسب النوع، خمس خدمات في كل مرة.</p>
            </button>

            <Link
              to="/admin/modules"
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <Layers className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">إدارة الحزم</h2>
              <p className="mt-2 text-sm text-slate-600">اختر المؤسسة ثم فعّل أو عطّل خدماتها.</p>
            </Link>

            <button
              type="button"
              onClick={() => setGoal("protection")}
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">حماية الاستهلاك</h2>
              <p className="mt-2 text-sm text-slate-600">اعرض حدود التنبيه وما يحتاج موافقتك فقط.</p>
            </button>

            <Link
              to="/admin/platform-monitor"
              className="min-h-36 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-black text-slate-950">صحة الخدمات</h2>
              <p className="mt-2 text-sm text-slate-600">انتقل للمشكلات المهمة فقط عند الحاجة.</p>
            </Link>
          </section>
        ) : null}

        {goal === "services" ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <button
              type="button"
              onClick={() => {
                setGoal(null);
                setSubscriptionClass(null);
                setPage(0);
              }}
              className="inline-flex items-center gap-2 text-sm font-bold text-blue-700"
            >
              <ArrowLeft className="h-4 w-4 rotate-180" />العودة
            </button>

            <h2 className="mt-5 text-xl font-black text-slate-950">الخدمات الحالية</h2>
            <p className="mt-1 text-sm text-slate-600">اختر نوعًا واحدًا أولًا.</p>

            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {CLASS_LABELS.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSubscriptionClass(item.id);
                    setPage(0);
                  }}
                  className={`rounded-xl border px-3 py-3 text-sm font-bold transition ${
                    subscriptionClass === item.id
                      ? "border-blue-600 bg-blue-50 text-blue-800"
                      : "border-slate-200 text-slate-700 hover:border-blue-300"
                  }`}
                >
                  {item.label} · {data.summary.byClass[item.id] ?? 0}
                </button>
              ))}
            </div>

            {subscriptionClass ? (
              <div className="mt-5 space-y-3">
                {visibleServices.map(service => (
                  <article key={service.id} className="rounded-2xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-black text-slate-950">{service.service}</h3>
                        <p className="mt-1 text-sm leading-6 text-slate-600">{service.measurableOutcome}</p>
                      </div>
                      <a
                        href={service.controlUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white"
                      >
                        فتح الخدمة <ExternalLink className="h-4 w-4" />
                      </a>
                    </div>
                  </article>
                ))}

                {pageCount > 1 ? (
                  <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      disabled={page === 0}
                      onClick={() => setPage(current => Math.max(0, current - 1))}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-40"
                    >
                      السابق
                    </button>
                    <span className="text-xs text-slate-500">{page + 1} / {pageCount}</span>
                    <button
                      type="button"
                      disabled={page >= pageCount - 1}
                      onClick={() => setPage(current => Math.min(pageCount - 1, current + 1))}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-40"
                    >
                      التالي
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}

        {goal === "protection" ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <button
              type="button"
              onClick={() => setGoal(null)}
              className="inline-flex items-center gap-2 text-sm font-bold text-blue-700"
            >
              <ArrowLeft className="h-4 w-4 rotate-180" />العودة
            </button>

            <h2 className="mt-5 text-xl font-black text-slate-950">حماية الاستهلاك</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {data.policy.thresholds.map(item => (
                <div key={item.percent} className="rounded-2xl border border-blue-100 bg-blue-50 p-4">
                  <p className="text-2xl font-black text-blue-900">{item.percent}٪</p>
                  <p className="mt-2 text-sm leading-6 text-blue-800">{item.action}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm leading-7 text-slate-700">
              <p>• لا إلغاء أو دفع أو تجديد تلقائي دون قرار معتمد.</p>
              <p>• الإجراءات الحساسة تتوقف حتى موافقة المالك.</p>
              <p>• عند ارتفاع الاستهلاك تظهر الأعمال الأعلى أولوية أولًا.</p>
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
