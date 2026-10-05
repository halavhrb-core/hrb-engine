import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  Building2,
  CheckCircle2,
  Layers3,
  Link2,
  Loader2,
  LogIn,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  Workflow,
  Zap,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

type Props = { onEnter?: () => void };

const VALUE_CARDS = [
  {
    title: "نقدم لك",
    description: "منصة موحّدة تساعد مؤسستك على إدارة أعمالها من مكان واحد دون تشتيت بين أنظمة متعددة.",
    icon: Layers3,
  },
  {
    title: "نفيدك في",
    description: "ترتيب العمل، متابعة ما يحتاج انتباهك، وإظهار ما يخص مؤسستك وحسابك فقط.",
    icon: Sparkles,
  },
  {
    title: "نقوم عنك بـ",
    description: "تشغيل الخدمات المتاحة والمربوطة فعلياً وإرجاع النتيجة داخل HRB بدلاً من ترك طلبات بلا تنفيذ.",
    icon: Workflow,
  },
] as const;

const SERVICE_AREAS = [
  { title: "إدارة وتشغيل", description: "مساحة عمل موحّدة لمتابعة أعمال المؤسسة وخدماتها.", icon: Building2 },
  { title: "ربط وتكامل", description: "ربط الخدمات التي تحتاجها المؤسسة من خلال مسارات واضحة ومحكومة.", icon: Link2 },
  { title: "تقارير ورؤية", description: "نتائج وتقارير تساعدك على معرفة الوضع واتخاذ القرار.", icon: BarChart3 },
  { title: "وكيل HRB", description: "مساعد داخل المنصة يوجّهك للخدمة المناسبة والخطوة التالية.", icon: MessageSquareText },
  { title: "صلاحيات وحماية", description: "كل مستخدم يرى ما يخصه فقط وفق صلاحيات مؤسسته.", icon: ShieldCheck },
  { title: "تجربة مخصصة", description: "بعد التسجيل تُرتّب الواجهة لتعرض ما يناسب نشاط مؤسستك فقط.", icon: CheckCircle2 },
] as const;

const START_STEPS = [
  { number: "01", title: "أنشئ حسابك", description: "ابدأ بتسجيل الدخول أو إنشاء حساب جديد في HRB." },
  { number: "02", title: "عرّف مؤسستك", description: "أدخل بيانات المؤسسة واختر نشاطها بعد الدخول." },
  { number: "03", title: "استخدم خدماتك", description: "تظهر لك الخدمات المناسبة لحسابك ونشاطك فقط." },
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
            <div className="grid size-10 place-items-center rounded-xl bg-primary">
              <Zap className="size-5 text-primary-foreground" />
            </div>
            <div>
              <p className="text-sm font-extrabold">HRB</p>
              <p className="text-xs text-muted-foreground">منصة لإدارة الأعمال</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold"
            >
              <LogIn className="size-4" />
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => navigate("/login?mode=signup")}
              className="hidden items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground sm:inline-flex"
            >
              ابدأ مع HRB
              <ArrowLeft className="size-4" />
            </button>
          </div>
        </div>
      </header>

      <main>
        {retailClosureToken ? (
          <section className="mx-auto max-w-6xl px-5 pt-8 sm:px-6 sm:pt-12">
            <div className={`rounded-3xl border p-6 shadow-sm ${bootstrap.isError ? "border-red-200 bg-red-50" : "border-blue-200 bg-blue-50"}`}>
              {bootstrap.isLoading ? (
                <div className="flex items-center gap-3 text-sm text-slate-700">
                  <Loader2 className="size-5 animate-spin" />
                  جارٍ التحقق من رابط المؤسسة…
                </div>
              ) : bootstrap.isError ? (
                <div>
                  <p className="font-black text-red-900">رابط المؤسسة غير صالح أو منتهي</p>
                  <p className="mt-2 text-sm leading-6 text-red-700">لم تُقرأ بيانات تشغيلية. اطلب رابطاً جديداً من المؤسسة.</p>
                </div>
              ) : bootstrap.data ? (
                <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                  <div className="flex items-start gap-3">
                    <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-700 text-white">
                      <Link2 className="size-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-blue-700">تم التعرف على رابط HRB</p>
                      <h1 className="mt-1 text-2xl font-black text-slate-950">{bootstrap.data.businessLabel}</h1>
                      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-700">
                        لا تُعرض بيانات المؤسسة قبل تسجيل الدخول وربط الجلسة بالحساب الصحيح.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={continueActivation}
                    disabled={bootstrap.data.state === "EXPIRED"}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-bold text-white disabled:opacity-50"
                  >
                    <LogIn className="size-4" />
                    تسجيل الدخول والمتابعة
                  </button>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        <section className="relative overflow-hidden border-b border-border">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-6 sm:py-28 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary">
                <Sparkles className="size-3.5" />
                منصة HRB لإدارة الأعمال
              </div>

              <h1 className="mt-5 text-4xl font-black leading-tight tracking-tight sm:text-6xl">
                أعمالك أوضح،
                <br />
                وإدارتها أقرب إليك.
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-8 text-muted-foreground sm:text-lg">
                HRB منصة لإدارة الأعمال تساعد المؤسسات على تنظيم العمل، ربط الخدمات، متابعة النتائج، والوصول إلى ما تحتاجه من مكان واحد.
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => navigate("/login?mode=signup")}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-foreground shadow-sm"
                >
                  ابدأ مع HRB
                  <ArrowLeft className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/login")}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-border bg-background px-6 py-3 text-sm font-bold"
                >
                  لدي حساب
                  <LogIn className="size-4" />
                </button>
              </div>

              <p className="mt-4 text-xs leading-6 text-muted-foreground">
                بعد التسجيل فقط تبدأ تهيئة المؤسسة واختيار النشاط والخدمات المناسبة للحساب.
              </p>
            </div>

            <div className="rounded-[2rem] border border-border bg-card p-6 shadow-sm sm:p-8">
              <p className="text-xs font-bold text-primary">تعرف على HRB</p>
              <h2 className="mt-2 text-2xl font-black">منصة واحدة لإدارة أعمال مؤسستك</h2>
              <p className="mt-4 text-sm leading-7 text-muted-foreground">
                صُممت HRB لتجمع إدارة العمل والخدمات المساندة في تجربة واحدة واضحة، بحيث لا يرى العميل قوائم لا تخصه ولا خدمات غير جاهزة للاستخدام.
              </p>

              <div className="mt-6 space-y-3">
                {[
                  "واجهة موحّدة بدل التنقل بين مسارات متفرقة",
                  "خدمات تظهر حسب حساب المؤسسة بعد التسجيل",
                  "نتيجة أو خطوة ربط واضحة بدلاً من صفحات فارغة",
                ].map(item => (
                  <div key={item} className="flex items-start gap-3 rounded-xl bg-muted/50 p-3">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" />
                    <span className="text-sm leading-6">{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold text-primary">ماذا تقدم HRB؟</p>
            <h2 className="mt-2 text-3xl font-black">نخدم إدارة الأعمال من خلال تجربة واحدة مترابطة</h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              لا نعرض تفاصيل القطاعات للزائر. بعد التسجيل، تُخصص المنصة وفق بيانات المؤسسة وما يناسبها فعلياً.
            </p>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {VALUE_CARDS.map(item => {
              const Icon = item.icon;
              return (
                <article key={item.title} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                  <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-5" />
                  </span>
                  <h3 className="mt-4 font-black">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.description}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="border-y border-border bg-muted/30">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold text-primary">خدمات المنصة</p>
              <h2 className="mt-2 text-3xl font-black">ما تحتاجه المؤسسة، دون ازدحام في الواجهة</h2>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {SERVICE_AREAS.map(item => {
                const Icon = item.icon;
                return (
                  <article key={item.title} className="rounded-2xl border border-border bg-background p-5">
                    <Icon className="size-6 text-primary" />
                    <h3 className="mt-4 font-black">{item.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-6">
          <div className="text-center">
            <p className="text-xs font-bold text-primary">كيف تبدأ؟</p>
            <h2 className="mt-2 text-3xl font-black">ابدأ كعميل، ثم دع HRB ترتب تجربتك</h2>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {START_STEPS.map(step => (
              <article key={step.number} className="rounded-2xl border border-border bg-card p-5">
                <span className="text-3xl font-black text-primary/30">{step.number}</span>
                <h3 className="mt-3 font-black">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="px-5 pb-20 sm:px-6">
          <div className="mx-auto max-w-6xl rounded-[2rem] bg-slate-950 px-6 py-10 text-center text-white sm:px-10 sm:py-14">
            <p className="text-sm font-bold text-blue-200">HRB لإدارة الأعمال</p>
            <h2 className="mt-2 text-3xl font-black">ابدأ بتسجيل مؤسستك، والباقي يظهر لك في وقته.</h2>
            <p className="mx-auto mt-3 max-w-2xl text-sm leading-7 text-slate-300">
              لا تحتاج لاختيار خدمة أو نشاط وأنت ما زلت تتصفح. التسجيل هو بداية تجربة العميل داخل المنصة.
            </p>
            <button
              type="button"
              onClick={() => navigate("/login?mode=signup")}
              className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-bold text-slate-950"
            >
              ابدأ الآن
              <ArrowLeft className="size-4" />
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
