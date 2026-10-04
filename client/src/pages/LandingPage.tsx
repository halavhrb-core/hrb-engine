import { useNavigate } from "react-router-dom";
import { ArrowLeft, Building2, Camera, Link2, Loader2, LogIn, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { trpc } from "@/lib/trpc";

type Props = { onEnter?: () => void };

const CORE_CAPABILITIES = [
  { title: "تشغيل المؤسسة", description: "مساحة واحدة لإدارة العمل اليومي حسب الخدمات المفعلة فعلياً للحساب.", icon: Building2 },
  { title: "المسح الذكي", description: "تصوير موجّه للموقع وقياس اكتمال التغطية قبل إصدار النتائج.", icon: Camera },
  { title: "صلاحيات معزولة", description: "لا تظهر خدمات أو بيانات عميل آخر، ولا تظهر وحدة غير مفعلة للحساب.", icon: ShieldCheck },
] as const;

export default function LandingPage({ onEnter }: Props) {
  const navigate = useNavigate();
  const retailClosureToken = new URLSearchParams(window.location.search).get("retailClosure")?.trim() ?? "";
  const bootstrap = trpc.retailOperationalControls.closure.resolveBootstrap.useQuery(
    { token: retailClosureToken },
    { enabled: retailClosureToken.length >= 32, retry: false, refetchOnWindowFocus: false },
  );

  const continueActivation = () => {
    onEnter?.();
  };

  return (
    <div className="min-h-screen bg-background text-foreground" dir="rtl">
      <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-primary"><Zap className="size-5 text-primary-foreground" /></div>
            <div>
              <p className="text-sm font-extrabold">منصة HRB</p>
              <p className="text-xs text-muted-foreground">تشغيل موحّد للمؤسسة</p>
            </div>
          </div>
          <button type="button" onClick={() => navigate("/login")} className="inline-flex items-center gap-2 rounded-xl bg-foreground px-4 py-2 text-sm font-semibold text-background">
            <LogIn className="size-4" />دخول المنصة
          </button>
        </div>
      </header>

      <main>
        {retailClosureToken ? (
          <section className="mx-auto max-w-5xl px-5 pt-8 sm:pt-12">
            <div className={`rounded-3xl border p-6 shadow-sm ${bootstrap.isError ? "border-red-200 bg-red-50" : "border-blue-200 bg-blue-50"}`}>
              {bootstrap.isLoading ? (
                <div className="flex items-center gap-3 text-sm text-slate-700"><Loader2 className="size-5 animate-spin" />جارٍ التحقق من رابط المنشأة…</div>
              ) : bootstrap.isError ? (
                <div>
                  <p className="font-black text-red-900">رابط المنشأة غير صالح أو منتهي</p>
                  <p className="mt-2 text-sm leading-6 text-red-700">لم تُقرأ بيانات تشغيلية ولم يُنشأ مستأجر. اطلب رابطاً جديداً.</p>
                </div>
              ) : bootstrap.data ? (
                <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                  <div className="flex items-start gap-3">
                    <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-700 text-white"><Link2 className="size-5" /></div>
                    <div>
                      <p className="text-xs font-bold text-blue-700">تم التعرف على رابط تشغيل HRB</p>
                      <h1 className="mt-1 text-2xl font-black text-slate-950">{bootstrap.data.businessLabel}</h1>
                      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-700">حالة الرابط: {bootstrap.data.state}. لا يعرض الرابط بيانات تشغيلية قبل تسجيل الدخول وربط الجلسة بالمؤسسة الصحيحة.</p>
                    </div>
                  </div>
                  <button type="button" onClick={continueActivation} disabled={bootstrap.data.state === "EXPIRED"} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-bold text-white disabled:opacity-50">
                    <LogIn className="size-4" />تسجيل الدخول والمتابعة
                  </button>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        <section className="mx-auto max-w-5xl px-5 pb-12 pt-16 text-center sm:pt-24">
          <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary">
            <Sparkles className="size-3.5" />منصة تشغيل حسب احتياج كل مؤسسة
          </div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl">ابدأ بمؤسستك، ثم تظهر لك خدماتك فقط</h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
            لا تعرض الشاشة العامة كتالوج قطاعات أو خدمات عميل آخر. بعد الدخول تُبنى الواجهة من الحزمة المفعلة وصلاحيات الحساب.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => navigate("/login?trial=1")} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-sm">
              ابدأ الدخول <ArrowLeft className="size-4" />
            </button>
          </div>
        </section>

        <section className="mx-auto grid max-w-5xl gap-4 px-5 pb-20 md:grid-cols-3">
          {CORE_CAPABILITIES.map(item => {
            const Icon = item.icon;
            return (
              <article key={item.title} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="size-5" /></span>
                <h2 className="mt-4 font-bold">{item.title}</h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.description}</p>
              </article>
            );
          })}
        </section>
      </main>
    </div>
  );
}
