import { useNavigate } from "react-router-dom";
import { ArrowLeft, BarChart3, Building2, LayoutGrid, Link2, Loader2, LogIn, ShoppingCart, Truck, Users, Warehouse, Zap } from "lucide-react";
import GuestAgentGuide from "../components/GuestAgentGuide";
import { trpc } from "@/lib/trpc";

const SECTORS = [
  { id: "logistics", name: "اللوجستيات والنقل", tagline: "إدارة الأساطيل والشحنات والرحلات", modules: ["الرحلات", "الشحنات", "الأسطول", "التتبع المباشر", "السائقون", "طلبات النقل", "المصروفات"], icon: Truck, tone: "bg-blue-600", path: "/sectors/logistics" },
  { id: "retail", name: "السوبرماركت والتجزئة", tagline: "نقاط البيع والعروض وولاء العملاء", modules: ["نقطة بيع (كاشير)", "إدارة المخزون", "الباركود والأصناف", "العروض والخصومات", "التقارير اليومية", "ولاء العملاء"], icon: ShoppingCart, tone: "bg-emerald-600", path: "/sectors/retail" },
  { id: "warehouse", name: "المستودعات والمخزون", tagline: "المشتريات والجرد وقطع الغيار", modules: ["أوامر الشراء", "حركات المخزون", "قطع الغيار", "الجرد", "المحاسبة", "الراكد", "العملاء", "الفواتير", "الإعدادات", "التقارير"], icon: Warehouse, tone: "bg-orange-600", path: "/sectors/warehouse" },
  { id: "hr", name: "الموارد البشرية", tagline: "دورة حياة الموظف من التوظيف للرواتب", modules: ["الموظفون", "الحضور", "الرواتب", "الإجازات", "التوظيف", "التقييم"], icon: Users, tone: "bg-violet-600", path: "/sectors/hr" },
  { id: "finance", name: "المحاسبة والمالية", tagline: "دفاتر متوافقة مع فاتورة ZATCA", modules: ["دفتر الأستاذ", "القيود اليومية", "ZATCA", "الميزانية", "التقارير المالية", "مراكز التكلفة"], icon: BarChart3, tone: "bg-amber-600", path: "/sectors/finance" },
  { id: "projects", name: "المشاريع والمقاولات", tagline: "من جداول الكميات حتى المستخلصات", modules: ["جداول الكميات BOQ", "الجدول الزمني", "المطالبات", "الجودة والسلامة"], icon: Building2, tone: "bg-rose-600", path: "/sectors/projects" },
] as const;

type Props = { onEnter?: () => void };
export default function LandingPage({ onEnter }: Props) {
  const navigate = useNavigate();
  const retailClosureToken = new URLSearchParams(window.location.search).get("retailClosure")?.trim() ?? "";
  const bootstrap = trpc.retailOperationalControls.closure.resolveBootstrap.useQuery(
    { token: retailClosureToken },
    { enabled: retailClosureToken.length >= 32, retry: false, refetchOnWindowFocus: false },
  );
  const go = (path: string) => { onEnter?.(); navigate(path); };
  const continueActivation = () => {
    // Keep the opaque token in the URL only. AppContent will render Login after
    // dismissing this landing page, and Login preserves the activation target.
    onEnter?.();
  };
  return <div className="min-h-screen bg-background text-foreground" dir="rtl">
    <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3"><div className="grid size-10 place-items-center rounded-xl bg-primary"><Zap className="size-5 text-primary-foreground" /></div><div><p className="text-sm font-extrabold">منصة HRB</p><p className="text-xs text-muted-foreground">نظام تشغيلي موحّد للأعمال</p></div></div>
        <button type="button" onClick={() => navigate("/login")} className="inline-flex items-center gap-2 rounded-xl bg-foreground px-4 py-2 text-sm font-semibold text-background"><LogIn className="size-4" />دخول المنصة</button>
      </div>
    </header>
    <main>
      {retailClosureToken ? <section className="mx-auto max-w-5xl px-5 pt-8 sm:pt-12">
        <div className={`rounded-3xl border p-6 shadow-sm ${bootstrap.isError ? "border-red-200 bg-red-50" : "border-blue-200 bg-blue-50"}`}>
          {bootstrap.isLoading ? <div className="flex items-center gap-3 text-sm text-slate-700"><Loader2 className="size-5 animate-spin" />جارٍ التحقق من رابط المنشأة…</div> : bootstrap.isError ? <div><p className="font-black text-red-900">رابط المنشأة غير صالح أو منتهي</p><p className="mt-2 text-sm leading-6 text-red-700">لم تُقرأ بيانات تشغيلية ولم يُنشأ مستأجر. اطلب رابطاً جديداً.</p></div> : bootstrap.data ? <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between"><div className="flex items-start gap-3"><div className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-700 text-white"><Link2 className="size-5" /></div><div><p className="text-xs font-bold text-blue-700">تم التعرف على رابط تشغيل HRB</p><h1 className="mt-1 text-2xl font-black text-slate-950">{bootstrap.data.businessLabel}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-700">حالة الرابط: {bootstrap.data.state}. لا يعرض الرابط رقم المستأجر أو المخزون أو الفروع أو الموصلات؛ تسجيل الدخول مطلوب قبل أي ربط أو قراءة بيانات.</p></div></div><button type="button" onClick={continueActivation} disabled={bootstrap.data.state === "EXPIRED"} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-bold text-white disabled:opacity-50"><LogIn className="size-4" />تسجيل الدخول والمتابعة</button></div> : null}
        </div>
      </section> : null}
      <section className="mx-auto max-w-5xl px-5 pb-12 pt-16 text-center sm:pt-24">
        <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary"><Zap className="size-3.5" />منصة تشغيل مصممة للسوق السعودي</div>
        <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl">منصة واحدة لكل القطاعات</h1>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">نظام تشغيلي متكامل مصمم للسوق السعودي — محاسبة، مخزون، كاشير، شحنات، متابعة وأكثر.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => navigate("/login?trial=1")} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-sm">ابدأ التجربة المجانية <ArrowLeft className="size-4" /></button>
          <button type="button" onClick={() => go("/modules")} className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-3 text-sm font-semibold hover:bg-secondary"><LayoutGrid className="size-4" />استعراض كل الوحدات</button>
        </div>
      </section>
      <GuestAgentGuide onSignIn={() => navigate("/login?trial=1")} />
      <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-6">
        <div className="mb-5"><h2 className="text-xl font-bold">القطاعات المدعومة</h2><p className="mt-1 text-sm text-muted-foreground">وصول سريع إلى بيئة كل قطاع ووحداته التشغيلية.</p></div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{SECTORS.map((sector) => { const Icon = sector.icon; return <article key={sector.id} className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm">
          <div className="flex items-start gap-3"><div className={`grid size-12 shrink-0 place-items-center rounded-2xl text-white ${sector.tone}`}><Icon className="size-6" /></div><div><h3 className="font-bold">{sector.name}</h3><p className="text-sm text-muted-foreground">{sector.tagline}</p></div></div>
          <ul className="grid grid-cols-2 gap-2">{sector.modules.slice(0,6).map((m) => <li key={m} className="rounded-lg bg-secondary px-2.5 py-1.5 text-xs font-medium">{m}</li>)}</ul>
          <button type="button" onClick={() => go(sector.path)} className="mt-auto inline-flex items-center gap-1 self-start text-sm font-semibold text-primary hover:underline">فتح القطاع <ArrowLeft className="size-4" /></button>
        </article>; })}</div>
      </section>
    </main>
  </div>;
}
