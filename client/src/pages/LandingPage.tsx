import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Building2,
  Camera,
  CheckCircle2,
  ChevronLeft,
  Factory,
  Link2,
  Loader2,
  LogIn,
  Menu,
  ShieldCheck,
  Sparkles,
  Sprout,
  Store,
  Truck,
  Workflow,
  Zap,
  Cpu,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

type Props = { onEnter?: () => void };

/** Routes are real protected HRB workspaces; App.tsx redirects visitors through /login?next=... */
export const HRB_MARKETING_WORKSPACES = [
  {
    title: "المحاسبة والمالية",
    description: "الفواتير والحسابات والتقارير المالية في سياق العمليات.",
    path: "/accounting",
    label: "FIN",
    icon: BarChart3,
  },
  {
    title: "المؤسسات والتجزئة",
    description: "المبيعات والمخزون ونقاط البيع وإدارة الفروع.",
    path: "/retail",
    label: "POS",
    icon: Store,
  },
  {
    title: "الذكاء والأتمتة",
    description: "سير العمل والوكلاء ومهام المؤسسة الرقمية.",
    path: "/sectors/ai",
    label: "AI",
    icon: Cpu,
  },
  {
    title: "التشغيل والعمليات",
    description: "لوحة أعمال موحّدة للمهام والمواقع والموارد.",
    path: "/dashboard",
    label: "ERP",
    icon: Building2,
  },
  {
    title: "المصانع والتصنيع",
    description: "الأصول والإنتاج والعمليات بحسب طبيعة نشاطك.",
    path: "/sectors/manufacturing",
    label: "OPS",
    icon: Factory,
  },
  {
    title: "الربط والتكاملات",
    description: "موصلات فعلية تُعدّ وتُختبر من مساحة المؤسسة.",
    path: "/integrations",
    label: "API",
    icon: Link2,
  },
] as const;

export const HRB_MARKETING_CONNECTORS = [
  { id: "salla", name: "سلة", subtitle: "إعداد ربط المتجر" },
  { id: "zid", name: "زد", subtitle: "التفويض والتحقق" },
  { id: "telegram", name: "تيليجرام", subtitle: "إعداد بوت المؤسسة" },
  { id: "n8n", name: "الأتمتة", subtitle: "تدفقات العمل" },
  { id: "tiktok", name: "تيك توك", subtitle: "متطلبات تفويض القناة" },
  { id: "hik_connect", name: "الكاميرات", subtitle: "اعتماد الاتصال بالمزود" },
] as const;

const STEPS = [
  { title: "أنشئ حسابك", detail: "تسجيل الدخول والتسجيل الجديد مساران واضحان." },
  { title: "عرّف مؤسستك", detail: "حدد نشاطها والبيانات والصلاحيات الملائمة." },
  { title: "ابدأ التشغيل", detail: "انتقل إلى الأدوات الفعلية المتاحة لنشاطك." },
  { title: "اربط عند الحاجة", detail: "تُختبر خدمات المزود قبل إظهار حالة الاتصال." },
] as const;

export default function LandingPage({ onEnter }: Props) {
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const retailClosureToken = new URLSearchParams(window.location.search).get("retailClosure")?.trim() ?? "";
  const bootstrap = trpc.retailOperationalControls.closure.resolveBootstrap.useQuery(
    { token: retailClosureToken },
    { enabled: retailClosureToken.length >= 32, retry: false, refetchOnWindowFocus: false },
  );
  const continueActivation = () => {
    onEnter?.();
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F6F8FC] text-[#10213B]" dir="rtl">
      <div className="bg-[#081A32] px-4 py-2.5 text-center text-[11px] font-semibold tracking-wide text-[#C4D8F4] sm:text-xs">
        تعرف على HRB • منصة موحّدة لإدارة الأعمال والتشغيل والأتمتة
      </div>
      <header className="sticky top-0 z-50 border-b border-slate-200/75 bg-white/95 backdrop-blur-xl">
        <div className="mx-auto flex min-h-[78px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-7">
          <Link to="/" aria-label="HRB — الصفحة الرئيسية" className="flex shrink-0 items-center gap-3">
            <span className="grid size-11 place-items-center rounded-[15px] bg-[#0052FF] shadow-lg shadow-blue-600/15">
              <Zap className="size-6 fill-white text-white" aria-hidden="true" />
            </span>
            <span>
              <span className="block text-xl font-black leading-none tracking-tight">HRB</span>
              <span className="mt-1 block text-[10px] font-semibold text-slate-500">الأعمال في مكان واحد</span>
            </span>
          </Link>
          <nav aria-label="التعريف بالمنصة" className="hidden items-center gap-7 text-[13px] font-bold text-slate-600 lg:flex">
            <a href="#about" className="transition-colors hover:text-[#0052FF]">عن HRB</a>
            <a href="#why-hrb" className="transition-colors hover:text-[#0052FF]">لماذا HRB</a>
            <a href="#services" className="transition-colors hover:text-[#0052FF]">القطاعات</a>
            <a href="#connectors" className="transition-colors hover:text-[#0052FF]">التكاملات</a>
            <a href="#trust" className="transition-colors hover:text-[#0052FF]">الثقة والأمان</a>
            <a href="#start" className="transition-colors hover:text-[#0052FF]">كيف تبدأ</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/login" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 text-xs font-extrabold text-slate-800 transition-colors hover:bg-blue-50 sm:px-5 sm:text-sm">
              <LogIn className="size-4" aria-hidden="true" /> دخول
            </Link>
            <Link to="/login?mode=signup" className="hidden min-h-11 items-center gap-2 rounded-xl bg-[#0052FF] px-5 text-sm font-extrabold text-white shadow-lg shadow-blue-600/20 transition-all hover:-translate-y-0.5 hover:bg-blue-700 sm:inline-flex">
              ابدأ الآن <ArrowLeft className="size-4" aria-hidden="true" />
            </Link>
            <button type="button" aria-label="القائمة" aria-expanded={mobileNavOpen} aria-controls="mobile-public-nav" onClick={() => setMobileNavOpen(!mobileNavOpen)} className="grid size-11 place-items-center rounded-xl border border-slate-200 lg:hidden">
              <Menu className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        {mobileNavOpen && (
          <nav id="mobile-public-nav" aria-label="أقسام المنصة للجوال" className="grid gap-1 border-t border-slate-100 bg-white px-5 py-3 text-sm font-bold lg:hidden">
            {[
              { text: "عن HRB", href: "#about" },
              { text: "لماذا HRB", href: "#why-hrb" },
              { text: "الخدمات", href: "#services" },
              { text: "الموصلات", href: "#connectors" },
              { text: "الثقة والأمان", href: "#trust" },
              { text: "كيف تبدأ", href: "#start" },
            ].map(item => (
              <a key={item.href} href={item.href} onClick={() => setMobileNavOpen(false)} className="rounded-xl px-4 py-2.5 text-slate-700 hover:bg-blue-50">
                {item.text}
              </a>
            ))}
          </nav>
        )}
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


        <section id="about" aria-labelledby="hrb-hero-heading" className="relative isolate scroll-mt-28 overflow-hidden bg-[#081A32]">
          <div aria-hidden="true" className="pointer-events-none absolute -right-28 top-6 size-[470px] rounded-full bg-blue-600/10 blur-[110px]" />
          <div aria-hidden="true" className="pointer-events-none absolute -left-40 bottom-0 size-[400px] rounded-full bg-blue-500/10 blur-[130px]" />
          <div className="relative mx-auto grid max-w-7xl items-center gap-11 px-5 py-16 sm:px-7 sm:py-24 lg:grid-cols-[1fr_1.08fr] lg:gap-20">
            <div className="order-2 overflow-hidden rounded-[28px] border border-[#2A567A] bg-[#102943] p-4 shadow-2xl shadow-black/20 sm:p-7 lg:order-1" aria-label="معاينة تفاعلية لأقسام إدارة الأعمال">
              <div className="flex items-center justify-between gap-3">
                <span className="rounded-full bg-[#204669] px-3 py-1.5 text-[11px] font-bold text-[#CBE4FF]">معاينة الواجهة</span>
                <div className="text-right">
                  <p className="text-base font-black text-white sm:text-lg">مركز الأعمال الموحّد</p>
                  <p className="mt-1 text-[10px] text-[#ABC6E2]">من التشغيل اليومي إلى الأتمتة والذكاء</p>
                </div>
              </div>
              <Link to="/dashboard" className="mt-6 flex min-h-36 flex-col justify-center rounded-2xl bg-[#F2F7FF] p-5 transition-transform hover:-translate-y-0.5 sm:flex-row sm:items-center sm:justify-between" aria-label="فتح لوحة المعلومات بعد تسجيل الدخول">
                <div className="order-2 mt-5 flex h-20 items-end gap-2 sm:order-1 sm:mt-0" aria-hidden="true">
                  {[36, 52, 72, 58, 84, 66].map((height, index) => (
                    <span key={index} className={index === 4 ? "w-5 rounded-t-lg bg-[#0052FF]" : "w-5 rounded-t-lg bg-[#82AEFF]"} style={{ height }} />
                  ))}
                </div>
                <div className="order-1 text-right sm:order-2">
                  <p className="text-xs font-black text-[#0052FF]">نظرة تشغيلية موحّدة</p>
                  <p className="mt-2 text-xl font-black leading-relaxed text-[#081A32]">من البيانات إلى القرار</p>
                  <p className="mt-1 max-w-64 text-xs leading-6 text-slate-500">تنظيم العمليات والمهام والاعتمادات في مساحة واحدة</p>
                </div>
              </Link>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Link to="/accounting" className="rounded-2xl border border-blue-300/15 bg-[#1B3959] p-4 transition-colors hover:bg-[#28507B]">
                  <BarChart3 className="mb-3 size-5 text-[#8FB9FA]" aria-hidden="true" />
                  <p className="text-sm font-black text-white">المالية والتقارير</p>
                  <p className="mt-1 text-[11px] text-[#AEC8E4]">فتح المحاسبة</p>
                </Link>
                <Link to="/inventory" className="rounded-2xl border border-blue-300/15 bg-[#1B3959] p-4 transition-colors hover:bg-[#28507B]">
                  <Store className="mb-3 size-5 text-[#8FB9FA]" aria-hidden="true" />
                  <p className="text-sm font-black text-white">العمليات والمخزون</p>
                  <p className="mt-1 text-[11px] text-[#AEC8E4]">فتح المخزون</p>
                </Link>
              </div>
              <Link to="/integrations" className="mt-3 flex min-h-[76px] items-center justify-between rounded-2xl border border-blue-300/15 bg-[#1B3959] px-4 transition-colors hover:bg-[#28507B]">
                <span className="rounded-full bg-[#245176] px-3 py-1.5 text-[10px] font-bold text-[#AEE0F6]">بحسب التفعيل</span>
                <span className="text-right"><span className="block text-sm font-black text-white">التكاملات والوكلاء</span><span className="mt-1 block text-[11px] text-[#AEC8E4]">افتح مركز إعداد الموصلات</span></span>
              </Link>
              <p className="mt-4 text-center text-[10px] text-[#92B5D2]">واجهة معاينة توضيحية دون إحصاءات تشغيلية مختلقة</p>
            </div>

            <div className="order-1 text-right lg:order-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-blue-400/15 bg-[#163F66] px-4 py-2 text-xs font-bold text-[#A8F0F3]">
                <Sparkles className="size-4" aria-hidden="true" />
                ذكاء • إدارة • أتمتة
              </div>
              <h1 id="hrb-hero-heading" className="mt-7 max-w-[650px] text-[38px] font-black leading-[1.5] tracking-tight text-white sm:text-5xl sm:leading-[1.45] lg:text-[53px]">
                من إدارة المهام<br />إلى قيادة أعمالك<br /><span className="text-[#91B8FF]">في منصة واحدة.</span>
              </h1>
              <p className="mt-6 max-w-2xl text-sm leading-8 text-[#C0D2E8] sm:text-base sm:leading-9">
                نظام ERP / SaaS متعدد المؤسسات؛ HRB توحّد تشغيل المؤسسات والمصانع والمتاجر والمزارع، مع المحاسبة وإدارة الموارد والذكاء والأتمتة والتكاملات، في تجربة عربية واضحة ومترابطة.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <button type="button" onClick={() => navigate("/login?mode=signup")} className="inline-flex min-h-13 items-center justify-center gap-3 rounded-2xl bg-[#0052FF] px-7 py-3.5 text-sm font-black text-white shadow-xl shadow-blue-600/20 transition-transform hover:-translate-y-0.5">
                  ابدأ مع HRB <ArrowLeft className="size-5" aria-hidden="true" />
                </button>
                <button type="button" onClick={() => navigate("/login")} className="inline-flex min-h-13 items-center justify-center gap-3 rounded-2xl border border-[#426180] bg-[#1A385A] px-7 py-3.5 text-sm font-black text-white transition-colors hover:bg-[#2A4C73]">
                  لدي حساب <LogIn className="size-4" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-5 text-xs leading-7 text-[#9BB5D1]">تُفعّل الخدمات الخارجية وفق جاهزية المؤسسة وموصلاتها وصلاحياتها.</p>
            </div>
          </div>
        </section>

        <section id="why-hrb" aria-label="أهم مزايا المنصة" className="border-b border-slate-200 bg-white">
          <div className="mx-auto grid max-w-7xl gap-3 px-5 py-7 sm:px-7 md:grid-cols-3">
            {[
              { title: "منصة واحدة", detail: "تشغيل مترابط دون تنقل بين أنظمة معزولة", number: "01" },
              { title: "تتكيف مع نشاطك", detail: "لوحات وأدوات حسب المؤسسة والصلاحيات", number: "02" },
              { title: "ربط عند الحاجة", detail: "موصلات تُعتمد وتُختبر قبل التشغيل", number: "03" },
            ].map(item => (
              <div key={item.number} className="flex items-center gap-4 rounded-2xl bg-[#F5F8FE] p-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#E6EFFF] text-sm font-black text-[#0052FF]">{item.number}</span>
                <div><h2 className="font-black">{item.title}</h2><p className="mt-1 text-xs leading-6 text-slate-500">{item.detail}</p></div>
              </div>
            ))}
          </div>
        </section>

        <section id="services" aria-labelledby="hrb-services-heading" className="scroll-mt-28 bg-[#F6F8FC] px-5 py-20 sm:px-7 sm:py-24">
          <div className="mx-auto max-w-7xl">
            <div className="text-right">
              <span className="inline-flex rounded-full bg-[#E8F0FF] px-4 py-2 text-xs font-black text-[#0052FF]">حلول تتوسع مع أعمالك</span>
              <h2 id="hrb-services-heading" className="mt-5 max-w-3xl text-3xl font-black leading-relaxed text-[#10213B] sm:text-4xl">كل قطاعات أعمالك، تحت سقف واحد.</h2>
              <p className="mt-3 max-w-3xl text-sm leading-8 text-slate-500">قدرات مختلفة لكل قطاع، ونواة تشغيل واحدة. اختر الخدمة وانتقل إلى مساحتها الحقيقية في HRB؛ وإذا لم تكن قد سجلت دخولك، تُستكمل الرحلة عبر تسجيل الدخول أولًا.</p>
            </div>
            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {HRB_MARKETING_WORKSPACES.map(item => {
                const Icon = item.icon;
                return (
                  <Link key={item.path} to={item.path} className="group relative flex min-h-[225px] flex-col rounded-[22px] border border-[#E6ECF5] bg-white p-6 shadow-sm transition-all hover:-translate-y-1 hover:border-blue-200 hover:shadow-xl hover:shadow-blue-950/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0052FF]">
                    <div className="flex items-center justify-between">
                      <span className="grid h-11 min-w-11 place-items-center rounded-xl bg-[#EAF1FF] px-2 text-xs font-black text-[#0052FF]">{item.label}</span>
                      <Icon className="size-6 text-[#0052FF]" aria-hidden="true" />
                    </div>
                    <h3 className="mt-7 text-lg font-black">{item.title}</h3>
                    <p className="mt-2 flex-1 text-xs leading-7 text-slate-500">{item.description}</p>
                    <span className="mt-5 inline-flex items-center gap-2 text-xs font-black text-[#0052FF]">فتح الخدمة <ChevronLeft className="size-4 transition-transform group-hover:-translate-x-1" aria-hidden="true" /></span>
                  </Link>
                );
              })}
            </div>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <Link to="/sectors/agriculture" className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white px-4 py-2.5 text-xs font-bold text-[#0052FF]"><Sprout className="size-4" /> إدارة المزارع <ArrowUpRight className="size-4" /></Link>
              <Link to="/logistics/tracking" className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white px-4 py-2.5 text-xs font-bold text-[#0052FF]"><Truck className="size-4" /> الأسطول والتتبع <ArrowUpRight className="size-4" /></Link>
              <Link to="/monitoring/cameras" className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white px-4 py-2.5 text-xs font-bold text-[#0052FF]"><Camera className="size-4" /> المراقبة والكاميرات <ArrowUpRight className="size-4" /></Link>
            </div>
          </div>
        </section>

        <section id="connectors" aria-labelledby="hrb-connectors-heading" className="scroll-mt-28 bg-white px-5 py-20 sm:px-7">
          <div className="mx-auto grid max-w-7xl items-center gap-9 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {HRB_MARKETING_CONNECTORS.map(connector => (
                <Link key={connector.id} to={"/integrations?connector=" + encodeURIComponent(connector.id)} className="group rounded-2xl border border-slate-200 bg-[#F8FAFE] p-4 transition-all hover:border-blue-200 hover:bg-blue-50">
                  <div className="mb-4 flex items-center justify-between">
                    <Link2 className="size-5 text-[#0052FF]" aria-hidden="true" />
                    <ArrowUpRight className="size-4 text-slate-400 group-hover:text-[#0052FF]" aria-hidden="true" />
                  </div>
                  <h3 className="font-black">{connector.name}</h3>
                  <p className="mt-1 text-[11px] leading-5 text-slate-500">{connector.subtitle}</p>
                </Link>
              ))}
            </div>
            <div className="text-right">
              <span className="inline-flex rounded-full bg-[#E8F0FF] px-4 py-2 text-xs font-black text-[#0052FF]">الأتمتة والتكامل • من الإعداد إلى التحقق</span>
              <h2 id="hrb-connectors-heading" className="mt-5 text-3xl font-black leading-relaxed sm:text-4xl">تكاملات فعلية،<br />لا واجهات دعائية فارغة.</h2>
              <p className="mt-5 text-sm leading-8 text-slate-600">اختيار أي موصل يفتح مسار إعداده داخل HRB بعد تسجيل الدخول. حفظ طلب الربط لا يعني نجاح الاتصال؛ لا تُعتبر المزامنة جاهزة إلا بعد التفويض والفحص الحقيقي لدى المزود.</p>
              <Link to="/integrations" className="mt-7 inline-flex min-h-12 items-center gap-3 rounded-xl bg-[#0052FF] px-6 py-3 text-sm font-black text-white transition-colors hover:bg-blue-700">
                استكشف مركز الربط <ArrowLeft className="size-4" />
              </Link>
            </div>
          </div>
        </section>

        <section id="trust" aria-labelledby="hrb-trust-heading" className="scroll-mt-28 bg-[#10233E] px-5 py-16 text-white sm:px-7 sm:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 md:grid-cols-2 md:items-center">
            <div className="grid gap-5">
              {[
                "الصلاحيات بحسب الدور ومساحة عمل المؤسسة",
                "التحقق قبل اعتبار أي موصل نشطًا",
                "المراجعة وسجلات الإجراءات دون مشاركة الأسرار في الواجهة",
              ].map(text => (
                <p key={text} className="flex items-start gap-3 text-sm font-bold leading-7 text-[#C8DFFA]">
                  <CheckCircle2 className="mt-1 size-5 shrink-0 text-[#93DCEF]" aria-hidden="true" /> {text}
                </p>
              ))}
            </div>
            <div className="text-right">
              <span className="inline-flex items-center gap-2 rounded-full bg-[#204769] px-4 py-2 text-xs font-bold text-[#9CE8EB]"><ShieldCheck className="size-4" /> الثقة والأمان</span>
              <h2 id="hrb-trust-heading" className="mt-5 text-2xl font-black leading-relaxed sm:text-3xl">خدماتك تظهر حسب الصلاحيات،<br />وتعمل بعد التحقق من جاهزيتها.</h2>
              <p className="mt-3 text-sm leading-8 text-[#AFC8E4]">المساحة العامة للتعريف بالمنصة منفصلة عن بيانات المؤسسة المحمية.</p>
            </div>
          </div>
        </section>

        <section id="start" aria-labelledby="hrb-start-heading" className="scroll-mt-28 bg-[#EAF1FF] px-5 py-20 sm:px-7">
          <div className="mx-auto max-w-7xl">
            <div className="text-center">
              <span className="inline-block rounded-full bg-[#D9E7FF] px-4 py-2 text-xs font-black text-[#0052FF]">كيف تعمل المنصة؟</span>
              <h2 id="hrb-start-heading" className="mt-5 text-3xl font-black sm:text-4xl">ابدأ رحلتك مع HRB اليوم</h2>
              <p className="mx-auto mt-4 max-w-2xl text-sm leading-8 text-slate-600">أنشئ حسابك، عرّف مؤسستك، واكتشف الأدوات المناسبة لأعمالك.</p>
            </div>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((step, i) => (
                <div key={step.title} className="rounded-2xl border border-blue-100 bg-white p-5 text-right">
                  <span className="text-3xl font-black text-blue-200">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="mt-4 text-base font-black">{step.title}</h3>
                  <p className="mt-2 text-xs leading-6 text-slate-500">{step.detail}</p>
                </div>
              ))}
            </div>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              <Link to="/login?mode=signup" className="inline-flex min-h-13 items-center justify-center gap-3 rounded-xl bg-[#0052FF] px-7 py-3 text-sm font-black text-white hover:bg-blue-700">
                إنشاء حساب <ArrowLeft className="size-4" />
              </Link>
              <Link to="/login" className="inline-flex min-h-13 items-center justify-center gap-3 rounded-xl border border-blue-200 bg-white px-7 py-3 text-sm font-black text-[#10213B] hover:bg-blue-50">
                تسجيل الدخول <LogIn className="size-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <footer className="bg-[#081A32] px-5 py-10 text-white sm:px-7">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-5 text-center sm:flex-row sm:text-right">
          <div><p className="text-lg font-black">HRB.IT.COM</p><p className="mt-2 text-xs leading-6 text-slate-400">واجهة تعريفية • الخدمات وفق الاشتراك والتفعيل</p></div>
          <nav aria-label="روابط الصفحة الختامية" className="flex flex-wrap justify-center gap-6 text-xs font-bold text-slate-300">
            <a href="#services" className="hover:text-white">الخدمات</a>
            <a href="#connectors" className="hover:text-white">التكاملات</a>
            <a href="#trust" className="hover:text-white">الثقة والأمان</a>
            <Link to="/login" className="hover:text-white">دخول</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}