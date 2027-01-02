import { MadarEntry } from "@/components/MadarEntry";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft, Boxes, Building2, Camera, ChevronDown, Factory, Link2, Loader2,
  LogIn, ReceiptText, ShieldCheck, ShoppingCart, Warehouse, Workflow,
} from "lucide-react";
import InterfaceReader from "@/components/InterfaceReader";
import { trpc } from "@/lib/trpc";
import { HRB_PUBLIC_FAQS, HRB_PUBLIC_HOME, HRB_PUBLIC_SERVICES } from "@shared/publicHomepageSeo";

type Props = { onEnter?: () => void };

const managementIcons = {
  "/inventory/items": Boxes,
  "/retail": ReceiptText,
  "/warehouse/purchase-orders": ShoppingCart,
  "/locations/branches": Building2,
};

const workspaces = [
  ...HRB_PUBLIC_SERVICES.map(item => ({ ...item, icon: managementIcons[item.workspacePath] })),
  { title: "المصانع والتصنيع", description: "راجع المواد الخام ودفعات الإنتاج.", icon: Factory, workspacePath: "/sectors/manufacturing" },
  { title: "المنشآت والكاميرات التجارية", description: "تابع مواقع العمل والتنبيهات المتاحة.", icon: Camera, workspacePath: "/monitoring/cameras" },
  { title: "المستودعات", description: "راجع مواقع التخزين وبيانات كل مستودع.", icon: Warehouse, workspacePath: "/locations/warehouses" },
  { title: "الأتمتة والتكامل", description: "راجع خيارات ربط متجرك وحالة الاتصال.", icon: Workflow, workspacePath: "/integrations" },
];

// A decorative storefront, without fabricated account metrics or customer data.
function Storefront() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 500 340" className="mx-auto w-full max-w-[460px]">
      <defs>
        <linearGradient id="shop-light" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#93ddff" /><stop offset="1" stopColor="#4385ee" />
        </linearGradient>
        <linearGradient id="shop-wall" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#fff" /><stop offset="1" stopColor="#c4dfff" />
        </linearGradient>
        <pattern id="shop-grid" width="30" height="30" patternUnits="userSpaceOnUse">
          <path d="M30 0H0V30" fill="none" stroke="#97bfff" strokeOpacity=".14" />
        </pattern>
      </defs>
      <circle cx="248" cy="179" r="159" fill="url(#shop-grid)" stroke="#365a9c" />
      <g fill="none" stroke="#6797ec" strokeDasharray="3 7" strokeLinecap="round" strokeWidth="2">
        <path d="M89 217H39V87H204M332 44H455V208H372" />
      </g>
      <g fill="#8dceff">
        <circle cx="39" cy="88" r="5" /><circle cx="455" cy="208" r="5" />
        <path d="m94 24 4 13 13 4-13 4-4 13-4-13-13-4 13-4Zm319 92 3 9 9 3-9 3-3 9-3-9-9-3 9-3Z"/>
      </g>
      <ellipse cx="250" cy="297" rx="219" ry="19" fill="#061739" opacity=".68" />
      <rect x="99" y="90" width="292" height="199" rx="9" fill="url(#shop-wall)" />
      <rect x="94" y="78" width="302" height="45" rx="9" fill="#e3f1ff" />
      <rect x="185" y="57" width="120" height="53" rx="10" fill="#153678" stroke="#a6cbff" strokeWidth="3" />
      <path d="M208 72v22m0-11h14m0-11v22m13 0V72h10a6 6 0 0 1 0 12h-10m9 0 8 10m12 0V72h10q12 6 0 11h-10 11q12 6 0 11h-11" fill="none" stroke="white" strokeWidth="5" strokeLinejoin="round" />
      <rect x="115" y="148" width="141" height="117" rx="7" fill="#153678" />
      <rect x="270" y="149" width="104" height="141" rx="7" fill="#153678" />
      <path d="M278 157h41v131h-41zm47 0h41v131h-41z" fill="url(#shop-light)" />
      <path d="m278 226 41-42v16l-41 42zm47-48 20-21h16l-36 37z" fill="#dff7ff" opacity=".4" />
      <path d="M311 224v15m22-15v15" stroke="white" strokeWidth="4" strokeLinecap="round" />
      {[0, 1].map(row => (
        <g key={row} transform={`translate(121 ${182 + 38 * row})`}>
          {[0, 1, 2, 3, 4].map(i => (
            <rect key={i} x={6 + i * 24} y={(i + row) % 2 ? 8 : 1} width="19" height={(i + row) % 2 ? 16 : 23}
              rx="3" fill={["#a1e2ff", "#fcbe6c", "#78b5ff"][(i + row) % 3]} />
          ))}
          <path d="M0 25h129" stroke="#b4d7ff" strokeWidth="5" />
        </g>
      ))}
      {Array.from({ length: 10 }, (_, i) => (
        <path key={i} d={`M${95 + i * 30} 118h30l${(i - 4) * 3} 31v4a16.5 16.5 0 0 1-33 0v-4Z`}
          fill={i % 2 ? "#f4fbff" : "#347cfa"} />
      ))}
      <rect x="88" y="286" width="314" height="10" rx="5" fill="#90baf0" />
      <g stroke="#a9662a" strokeWidth="1.5" fill="#ffc783">
        <rect x="50" y="254" width="58" height="44" rx="3"/><rect x="105" y="265" width="49" height="33" rx="3"/>
        <rect x="70" y="222" width="46" height="32" rx="3"/>
      </g>
      <path d="M79 255v17m50-6v12M93 223v13" stroke="#fff2d5" strokeWidth="10" />
      <circle cx="391" cy="65" r="30" fill="#a7dcff" stroke="#102956" strokeWidth="7" />
      <path d="m380 65 7 7 15-16" fill="none" stroke="#14376c" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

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
    <div className="min-h-screen bg-white text-slate-950 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-4 [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-4" dir="rtl" lang="ar" id="top">
      <a href="#about" className="sr-only focus:not-sr-only">تخطَّ إلى المحتوى</a>
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-[72px] max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <a href="#top" className="flex items-center gap-2 [&_img]:max-[360px]:hidden" aria-label="مَدار الأعمال | HRB Business">
            <img src="/icon.svg" alt="" width="38" height="38" />
            <span className="text-sm font-black leading-5 text-[#112951] sm:text-base">مَدار الأعمال<bdi dir="ltr" className="block text-xs font-bold text-blue-700">HRB Business</bdi></span>
          </a>
          <nav aria-label="التعريف بالمنصة" className="hidden items-center gap-8 text-sm font-bold text-slate-700 lg:flex [&_a:hover]:text-blue-700">
            <a href="#services">الخدمات</a>
            <a href="#trust">الثقة والأمان</a>
            <a href="#faq">الأسئلة الشائعة</a>
          </nav>
          <div className="flex items-center gap-2">
            <InterfaceReader className="min-h-11 min-w-11 border-slate-200" />
            <button type="button" onClick={() => navigate("/login")} className="min-h-11 rounded-xl bg-blue-700 px-2 text-sm font-bold text-white hover:bg-blue-800 sm:px-5">تسجيل الدخول</button>
          </div>
        </div>
      </header>
      <main>
        <MadarEntry />
        {retailClosureToken ? (
          <section data-reader-skip="" className="mx-auto max-w-6xl px-5 pt-8 sm:px-6 sm:pt-12">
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
                      <h2 className="mt-1 text-2xl font-black text-slate-950">{bootstrap.data.businessLabel}</h2>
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

        <section id="about" className="scroll-mt-20 bg-[radial-gradient(ellipse_at_left,#1b468f,#0b2248_68%)] text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-2 px-5 py-9 sm:px-6 sm:py-14 md:grid-cols-[1.1fr_1fr] lg:gap-12 lg:py-16">
            <div id="start">
              <p className="mb-3 text-sm font-bold text-blue-200">المؤسسات والتجزئة</p>
              <h1 className="max-w-lg text-balance text-[2.2rem] font-black leading-[1.4] sm:text-5xl lg:text-[3.5rem]">{HRB_PUBLIC_HOME.heading}</h1>
              <p className="mt-4 max-w-lg text-pretty text-base leading-8 text-blue-100 sm:text-lg">{HRB_PUBLIC_HOME.introduction}</p>
              <div className="mt-6 flex flex-wrap items-center gap-5 sm:mt-8">
                <button type="button" onClick={() => navigate("/login?mode=signup")} className="inline-flex min-h-12 items-center gap-3 rounded-xl bg-white px-5 font-bold text-[#082443] hover:bg-blue-100">
                  إنشاء حساب <ArrowLeft className="size-5" />
                </button>
                <a href="#management" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold hover:underline">
                  استكشف الخدمات <ChevronDown className="size-4" />
                </a>
              </div>
            </div>
            <div className="mx-auto w-[72%] max-w-xs md:w-full md:max-w-none"><Storefront /></div>
          </div>
        </section>

        <section id="services" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-10 sm:px-6 sm:py-16">
          <div id="why-hrb" className="scroll-mt-24">
            <h2 id="management" className="scroll-mt-24 text-2xl font-black text-[#112951] sm:text-3xl">خدمات إدارة الأعمال</h2>
            <p className="mt-2 leading-7 text-slate-600">اختر الخدمة التي تحتاجها. بعد التسجيل، تظهر لك الأدوات المتاحة حسب صلاحياتك.</p>
          </div>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {workspaces.map(item => (
              <li key={item.workspacePath}>
                <Link
                  to={"/login?mode=signup&next=" + encodeURIComponent(item.workspacePath)}
                  className="group grid h-full grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 rounded-2xl border border-slate-200 p-4 transition-colors hover:border-blue-400 hover:bg-blue-50/50 focus-visible:outline-blue-700 sm:items-start sm:p-5"
                >
                  <span className="row-span-2 grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-700 group-hover:bg-blue-700 group-hover:text-white sm:row-span-1">
                    <item.icon className="size-5" />
                  </span>
                  <h3 className="text-base font-extrabold text-[#112951] sm:col-span-3 sm:row-start-2 sm:mt-3 sm:text-lg">{item.title}</h3>
                  <p className="col-start-2 text-sm leading-6 text-slate-600 sm:col-span-3 sm:col-start-1 sm:row-start-3">{item.description}</p>
                  <ArrowLeft className="col-start-3 row-span-2 row-start-1 size-4 self-center text-blue-700 sm:row-span-1" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <div className="border-y border-slate-200 bg-slate-50">
          <div className="mx-auto grid max-w-6xl items-start gap-9 px-5 py-10 sm:px-6 sm:py-16 md:grid-cols-[1fr_1.6fr] md:gap-16">
            <section id="trust" className="scroll-mt-24">
              <ShieldCheck className="mb-3 size-8 text-blue-700" />
              <h2 className="text-xl font-black text-[#112951]">الثقة والأمان</h2>
              <p className="my-3 leading-8 text-slate-600">لكل موظف صلاحيات تحدد ما يمكنه الاطلاع عليه أو تعديله. إذا لم تظهر لك خدمة، راجع مسؤول منشأتك.</p>
              <Link to="/privacy" className="inline-flex min-h-11 items-center gap-2 font-bold text-blue-700 hover:underline">سياسة الخصوصية <ArrowLeft className="size-4" /></Link>
            </section>
            <section id="faq" className="scroll-mt-24">
              <h2 className="mb-3 text-2xl font-black text-[#112951]">الأسئلة الشائعة</h2>
              {HRB_PUBLIC_FAQS.map(item => (
                <details key={item.question} className="group border-b border-slate-200">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-bold text-slate-800 hover:text-blue-700 [&::-webkit-details-marker]:hidden">
                    {item.question}<ChevronDown className="size-5 shrink-0 text-blue-700 group-open:rotate-180" />
                  </summary>
                  <p className="pb-5 leading-8 text-slate-600">{item.answer}</p>
                </details>
              ))}
            </section>
          </div>
        </div>
      </main>
      <div className="mx-auto flex max-w-6xl justify-end px-5 py-3 text-sm text-slate-600 sm:px-6">
        <a href="#top" className="inline-flex min-h-11 items-center font-bold hover:text-blue-700">العودة للأعلى</a>
      </div>
    </div>
  );
}
