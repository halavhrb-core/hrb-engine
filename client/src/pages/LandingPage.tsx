import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  Building2,
  Camera,
  CheckCircle2,
  Factory,
  Link2,
  Loader2,
  LogIn,
  ShieldCheck,
  Sparkles,
  Sprout,
  Store,
  Truck,
  Workflow,
  Zap,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { HRB_PUBLIC_FAQS, HRB_PUBLIC_HOME, HRB_PUBLIC_SERVICES } from "@shared/publicHomepageSeo";

type Props = { onEnter?: () => void };

const VALUE_CARDS = [
  {
    title: "أتمتة الأعمال",
    description: "نُنظّم المتابعة ونؤتمت المهام المتكررة، لتمنح وقتك لما يستحق.",
    icon: Workflow,
  },
  {
    title: "تشغيل وقرارات",
    description: "رؤية أوضح للمبيعات والمخزون والموارد، وقرارات تستند إلى أعمالك.",
    icon: BarChart3,
  },
  {
    title: "أعمالك في مكان واحد",
    description: "اجمع متابعة أعمالك وخدماتك في مساحة واحدة تناسب احتياج منشأتك.",
    icon: Link2,
  },
] as const;

const WHY_HRB = [
  {
    title: "للمصانع",
    description: "تنظيم الإنتاج والمواد والمخزون، ومتابعة العمل من الطلب إلى التسليم.",
  },
  {
    title: "للمؤسسات والتجزئة",
    description: "مبيعات ومخزون ونقاط بيع ومشتريات وفروع وتقارير، في مساحة عمل واحدة لكل مؤسسة.",
  },
  {
    title: "للمزارع",
    description: "تنظيم الموارد والمخزون والمهام الميدانية لتبقى أعمال المزرعة تحت المتابعة.",
  },
  {
    title: "للعمليات المتحركة",
    description: "تنظيم الرحلات والمهام ومتابعة حركة العمل بحسب احتياج المنشأة.",
  },
] as const;

const SERVICE_AREAS = [
  { title: "المصانع والتصنيع", description: "إدارة المنتجات والدفعات والمواد الخام والمخزون ومتابعة التنفيذ.", icon: Factory, workspacePath: "/sectors/manufacturing" },
  { title: "المؤسسات والتجزئة", description: "مبيعات ونقاط بيع ومشتريات وفروع ومخزون وصلاحيات تشغيل.", icon: Store, workspacePath: "/retail" },
  { title: "المزارع", description: "تنظيم المواقع والموارد والعمليات الميدانية من لوحة موحدة.", icon: Sprout, workspacePath: "/sectors/agriculture" },
  { title: "الكاميرات والمراقبة", description: "متابعة مواقع العمل والتنبيهات عبر خدمات المراقبة المتاحة لمنشأتك.", icon: Camera, workspacePath: "/monitoring/cameras" },
  { title: "الأسطول والتتبع", description: "تنظيم الرحلات والمركبات ومتابعة المهام عبر خدمات منشأتك المتاحة.", icon: Truck, workspacePath: "/logistics/tracking" },
  { title: "الأتمتة والتكامل", description: "نربط خطوات العمل ونؤتمت المتابعة لتقل المهام المتكررة.", icon: Workflow, workspacePath: "/automation-center" },
] as const;

const START_STEPS = [
  { number: "01", title: "أنشئ حسابك", description: "ابدأ بإنشاء حساب جديد في HRB أو سجّل الدخول إذا كان لديك حساب." },
  { number: "02", title: "عرّف مؤسستك", description: "أدخل اسم المؤسسة ووصف عملها، وتجهز HRB خدماتها تلقائياً." },
  { number: "03", title: "امسح الموقع بذكاء", description: "صوّر المداخل والمخارج والمناطق وسجل قياساتها بمصادرها بعد قبول بيانات المؤسسة." },
  { number: "04", title: "اعتمد خطة التجهيز", description: "راجع الأجهزة المقترحة ومصادرها قبل تنفيذ أي تركيب أو شراء." },
  { number: "05", title: "اربط واختبر الأجهزة", description: "افصل بين الجهاز المطلوب والمركّب والاتصال المتحقق منه؛ لا تدّعِ اتصالًا قبل الاختبار." },
  { number: "06", title: "نظّم العمل", description: "استخدم الوحدات المتاحة للمخزون والتصنيع والعمالة مع الصلاحيات المؤسسية." },
] as const;

const TRUST_POINTS = [
  { title: "خصوصية بيانات مؤسستك", description: "مساحة عمل مستقلة تحمي بيانات منشأتك وتتيح الوصول للمستخدمين المصرح لهم." },
  { title: "صلاحيات واضحة لفريقك", description: "حدد مسؤوليات الموظفين ومن يستطيع الاطلاع والمراجعة والاعتماد." },
  { title: "خدمات تناسب عملك", description: "نظّم أعمال منشأتك واربط الخدمات التي تحتاجها من مساحة واحدة." },
  { title: "متابعة موثقة", description: "راجع الإجراءات والتغييرات وسجل المتابعة لاتخاذ قرارات مدعومة ببيانات." },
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
        <div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <a href="#top" className="flex items-center gap-3" aria-label="HRB">
            <div className="grid size-10 place-items-center rounded-xl bg-primary">
              <Zap className="size-5 text-primary-foreground" />
            </div>
            <div>
              <p className="text-sm font-extrabold">HRB</p>
              <p className="text-xs text-muted-foreground">منصة لإدارة الأعمال</p>
            </div>
          </a>

          <nav className="hidden items-center gap-5 text-sm font-semibold text-muted-foreground lg:flex" aria-label="التعريف بالمنصة">
            <a href="#about" className="transition hover:text-foreground">عن HRB</a>
            <a href="#why-hrb" className="transition hover:text-foreground">لماذا HRB</a>
            <a href="#services" className="transition hover:text-foreground">الخدمات</a>
            <a href="#trust" className="transition hover:text-foreground">الثقة والأمان</a>
            <a href="#start" className="transition hover:text-foreground">كيف تبدأ</a>
            <a href="#faq" className="transition hover:text-foreground">الأسئلة الشائعة</a>
          </nav>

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

      <main id="top">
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

        <section id="about" className="relative overflow-hidden border-b border-white/10 bg-[#081A32] text-white scroll-mt-24">
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:px-6 sm:py-28 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-300/20 bg-blue-300/10 px-3 py-1.5 text-xs font-semibold text-blue-200">
                <Sparkles className="size-3.5" />
                منصة HRB لإدارة الأعمال
              </div>

              <h1 className="mt-5 text-4xl font-black leading-tight tracking-tight text-white sm:text-6xl">
                <span className="mb-4 block text-base font-semibold leading-relaxed tracking-normal text-blue-200 sm:text-lg">{HRB_PUBLIC_HOME.heading}</span>
                نخفّف عبء الإدارة.
                <br />
                <span className="text-blue-200">ونضاعف قيمة العمل.</span>
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-8 text-slate-300 sm:text-lg">
                {HRB_PUBLIC_HOME.introduction}
              </p>

              <div className="mt-8 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => navigate("/login?mode=signup")}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#0052FF] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-blue-950/20 transition hover:bg-blue-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  ابدأ مع HRB
                  <ArrowLeft className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/login")}
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-6 py-3 text-sm font-bold text-white transition hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  لدي حساب
                  <LogIn className="size-4" />
                </button>
              </div>

              <p className="mt-4 text-xs leading-6 text-slate-300">
                أقل انشغالًا بالتفاصيل. أكثر تركيزًا على أعمالك.
              </p>
            </div>

            <div className="rounded-[2rem] border border-white/10 bg-[#122C4E] p-6 text-white shadow-2xl shadow-black/20 sm:p-8">
              <div className="mb-6 rounded-2xl bg-white p-5 text-slate-900 shadow-lg" aria-label="تصوّر توضيحي لمركز أعمال HRB">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-blue-700">نموذج للواجهة</span>
                  <span className="text-xs font-black">مركز الأعمال الموحّد</span>
                </div>
                <p className="mt-4 text-base font-black">من البيانات إلى القرار</p>
                <div className="mt-4 flex h-16 items-end gap-2" aria-hidden="true">
                  {[34, 52, 44, 72, 60, 90, 75].map((height, index) => (
                    <span key={index} className={index === 5 ? "flex-1 rounded-t-md bg-[#0052FF]" : "flex-1 rounded-t-md bg-blue-200"} style={{ height: height + "%" }} />
                  ))}
                </div>
                <p className="mt-3 text-[10px] leading-5 text-slate-500">تصوّر بصري للوحة الإدارة، وليس بيانات تشغيلية أو إحصاءات فعلية.</p>
              </div>
              <p className="text-xs font-bold text-blue-200">تعرف على HRB</p>
              <h2 className="mt-2 text-2xl font-black text-white">إدارة أخف. أثر أكبر.</h2>
              <p className="mt-4 text-sm leading-7 text-slate-300">
                كل ما يهم أعمالك في رؤية واضحة؛ ترتّب الأولويات وتتابع الإنجاز وتعرف خطوتك التالية.
              </p>

              <div className="mt-6 space-y-3">
                {[
                  "متابعة المبيعات والمخزون والموارد من مكان واحد",
                  "تنظيم المهام والمتابعة اليومية لفريقك",
                  "خدمات تختارها حسب احتياج أعمالك",
                ].map(item => (
                  <div key={item} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-blue-300" />
                    <span className="text-sm leading-6 text-slate-100">{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold text-primary">وقتك للأعمال التي تصنع الفرق</p>
            <h2 className="mt-2 text-3xl font-black">نُنظّم. نؤتمت. ونقرّب لك النتائج.</h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              من متابعة الطلبات إلى تنظيم المهام، اجعل يوم عملك أوضح وأسهل.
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

        <section id="why-hrb" className="border-y border-border bg-muted/30 scroll-mt-24">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold text-primary">مصممة لطبيعة عملك</p>
              <h2 className="mt-2 text-3xl font-black">إدارة تناسب طبيعة أعمالك</h2>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">
                يختلف ما يحتاجه المصنع عن المتجر أو المزرعة أو الأسطول، لذلك تُرتب الوظائف بحسب نشاط المؤسسة وصلاحياتها.
              </p>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-2">
              {WHY_HRB.map((item, index) => (
                <article key={item.title} className="rounded-2xl border border-border bg-background p-5">
                  <div className="flex items-start gap-4">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-black text-primary">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <h3 className="font-black">{item.title}</h3>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.description}</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="services" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-20 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-bold text-primary">قدرات HRB</p>
            <h2 className="mt-2 text-3xl font-black">خدمات تخدم يومك وتدعم نموك</h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              ابدأ بالخدمات المتاحة التي تحتاجها منشأتك، وتابع أعمالك من مكان واحد.
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICE_AREAS.map(item => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.title}
                  to={"/login?mode=signup&next=" + encodeURIComponent(item.workspacePath)}
                  aria-label={"استكشف خدمة " + item.title + " بعد إنشاء حسابك"}
                  className="group block rounded-2xl border border-border bg-card p-5 shadow-sm transition hover:-translate-y-1 hover:border-blue-200 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <Icon className="size-6 text-primary" />
                  <h3 className="mt-4 font-black">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.description}</p>
                  <span className="mt-5 inline-flex items-center gap-2 text-xs font-bold text-primary">
                    استكشف الخدمة بعد التسجيل
                    <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-1" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        <section id="management" className="border-t border-border bg-muted/20 scroll-mt-24">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-6">
            <div className="max-w-3xl">
              <p className="text-xs font-bold text-primary">خدمات إدارة الأعمال</p>
              <h2 className="mt-2 text-3xl font-black">إدارة المخزون والمبيعات والمشتريات والفروع</h2>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">
                اختر مجال إدارة العمل الذي تحتاجه. تتيح لك HRB الوصول إلى المساحات المفعلة لحساب مؤسستك وفق صلاحياتك.
              </p>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {HRB_PUBLIC_SERVICES.map(item => (
                <article key={item.title} className="rounded-2xl border border-border bg-background p-6 shadow-sm">
                  <h3 className="text-lg font-black">{item.title}</h3>
                  <p className="mt-3 text-sm leading-7 text-muted-foreground">{item.description}</p>
                  <Link
                    to={"/login?mode=signup&next=" + encodeURIComponent(item.workspacePath)}
                    className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-primary hover:underline"
                  >
                    استكشف الخدمة بعد التسجيل
                    <ArrowLeft className="size-4" />
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="trust" className="border-y border-border bg-slate-950 text-white scroll-mt-24">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-6">
            <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-blue-200">
                  <ShieldCheck className="size-4" />
                  الثقة والأمان
                </div>
                <h2 className="mt-4 text-3xl font-black">بياناتك بخصوصية. وفريقك بصلاحيات واضحة.</h2>
                <p className="mt-4 text-sm leading-7 text-slate-300">
                  تحكّم بمن يطّلع ومن يراجع ومن يعتمد، واحتفظ بمتابعة واضحة لأعمال مؤسستك.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {TRUST_POINTS.map(item => (
                  <article key={item.title} className="rounded-2xl border border-white/10 bg-white/5 p-5">
                    <CheckCircle2 className="size-5 text-blue-300" />
                    <h3 className="mt-4 font-black">{item.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-300">{item.description}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="faq" className="border-b border-border scroll-mt-24">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-6">
            <div className="max-w-3xl">
              <p className="text-xs font-bold text-primary">إجابات مباشرة</p>
              <h2 className="mt-2 text-3xl font-black">أسئلة شائعة عن HRB</h2>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">
                تعرف على خدمات HRB قبل التسجيل، وما الذي يعتمد على صلاحيات حساب مؤسستك وتجهيز خدماتها.
              </p>
            </div>
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              {HRB_PUBLIC_FAQS.map(item => (
                <article key={item.question} className="rounded-2xl border border-border bg-card p-6">
                  <h3 className="text-base font-black">{item.question}</h3>
                  <p className="mt-3 text-sm leading-7 text-muted-foreground">{item.answer}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="start" className="mx-auto max-w-6xl scroll-mt-24 px-5 py-20 sm:px-6">
          <div className="text-center">
            <p className="text-xs font-bold text-primary">بداية بسيطة</p>
            <h2 className="mt-2 text-3xl font-black">أعمالك تبدأ بخطوة</h2>
            <p className="mx-auto mt-3 max-w-2xl text-sm leading-7 text-muted-foreground">
              أنشئ حسابك، عرّفنا بأعمالك، وابدأ بالخدمات المناسبة لك.
            </p>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-4">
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
          <div className="mx-auto max-w-6xl rounded-[2rem] bg-primary px-6 py-10 text-center text-primary-foreground sm:px-10 sm:py-14">
            <p className="text-sm font-bold opacity-80">ابدأ مع HRB</p>
            <h2 className="mt-2 text-3xl font-black">امنح أعمالك مساحة أكبر للنمو.</h2>
            <p className="mx-auto mt-3 max-w-2xl text-sm leading-7 opacity-80">
              ابدأ مع HRB لتجربة إدارة أبسط، ومتابعة أوضح، ووقت أكثر لأعمالك.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate("/login?mode=signup")}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-bold text-slate-950"
              >
                إنشاء حساب
                <ArrowLeft className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate("/login")}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-6 py-3 text-sm font-bold text-white"
              >
                تسجيل الدخول
                <LogIn className="size-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-muted-foreground sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-bold text-foreground">HRB لإدارة الأعمال</p>
            <p className="mt-1 text-xs">منصة موحّدة لتنظيم خدمات المؤسسة وتجربتها التشغيلية.</p>
          </div>
          <div className="flex flex-wrap gap-4 text-xs font-semibold">
            <a href="#about" className="hover:text-foreground">عن HRB</a>
            <a href="#services" className="hover:text-foreground">الخدمات</a>
            <a href="#trust" className="hover:text-foreground">الثقة والأمان</a>
            <button type="button" onClick={() => navigate("/login")} className="hover:text-foreground">
              تسجيل الدخول
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
