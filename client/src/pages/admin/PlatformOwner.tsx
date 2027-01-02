import OwnerMailCheck from "./OwnerMailCheck";
import OwnerDevelopmentServices from "@/components/OwnerDevelopmentServices";
import { MapView } from "@/components/Map";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { madarBusiness, OwnerEssentials } from "@/components/MadarEntry";
import {
  Activity,
  ArrowLeft,
  Brain,
  Building2,
  FileText,
  Layers,
  Shield,
  ShieldAlert,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

type OwnerChoice = {
  to: string;
  title: string;
  description: string;
};

type OwnerGoal = {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  choices: readonly OwnerChoice[];
};

function ErrorCard({ title, message }: { title: string; message: string }) {
  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4" dir="rtl">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div>
          <p className="font-bold text-amber-950">{title}</p>
          <p className="mt-1 text-sm leading-6 text-amber-900">{message}</p>
        </div>
      </div>
    </div>
  );
}

const OWNER_GOALS: readonly OwnerGoal[] = [
  {
    id: "decisions",
    title: "القرارات العاجلة",
    description: "اعرض فقط ما يحتاج قرارك الآن.",
    icon: FileText,
    choices: [
      { to: "/command", title: "القرارات المطلوبة", description: "الموافقات والعوائق المرتبة حسب الأولوية." },
      { to: "/admin/platform-monitor", title: "المشكلات المهمة", description: "الحالات التي تحتاج تدخلاً أو متابعة." },
      { to: "/admin/activity-log", title: "السجل", description: "راجع الأثر المسجل عند الحاجة فقط." },
    ],
  },
  {
    id: "tenants",
    title: "المؤسسات والخدمات",
    description: "اختر إدارة المؤسسة أو حزمها فقط.",
    icon: Building2,
    choices: [
      { to: "/admin/integrations", title: "خدمات الربط والقوالب", description: "سلة وزد والتواصل والأجهزة والطبقة الذكية." },
      { to: "/admin/tenants", title: "المؤسسات", description: "إدارة حسابات المؤسسات دون فتح بياناتها التشغيلية." },
      { to: "/admin/modules", title: "الخدمات والحزم", description: "تفعيل الخدمات وفق صلاحيات المنصة." },
      { to: "/admin/subscription-control", title: "الاشتراكات وربط الحزم", description: "ربط الخطة بالخدمات المطلوبة." },
    ],
  },
  {
    id: "subscriptions",
    title: "الاشتراكات",
    description: "اعرض إجراءات الاشتراك فقط.",
    icon: Layers,
    choices: [
      { to: "/admin/subscription-control", title: "إدارة الاشتراكات", description: "الحالة والتغييرات المطلوب اعتمادها." },
      { to: "/admin/modules", title: "تعديل الحزمة", description: "الخدمات المرتبطة بالخطة." },
    ],
  },
  {
    id: "health",
    title: "صحة المنصة",
    description: "الحالة العامة بلا تفاصيل تقنية مشتتة.",
    icon: Activity,
    choices: [
      { to: "/admin/platform-monitor", title: "الحالة الآن", description: "المشكلات مرتبة من الأعلى أثرًا إلى الأقل." },
      { to: "/admin/activity-log", title: "ما الذي تغيّر؟", description: "السجل عند الحاجة للتحقق من تغيير سابق." },
    ],
  },
  {
    id: "readiness",
    title: "الجاهزية",
    description: "نتيجة مختصرة قبل أي تغيير حساس.",
    icon: Shield,
    choices: [
      { to: "/admin/readiness-overview", title: "فحص الجاهزية", description: "اعرض النتيجة المختصرة والبوابات المطلوبة." },
      { to: "/admin/smart-capture-readiness", title: "فحص المسح الذكي", description: "تحقق من التخزين والتحليل ودليل التشغيل الحقيقي عبر المؤسسات." },
      { to: "/command", title: "الإجراء التالي", description: "انتقل فقط إلى القرار الذي يحتاج موافقتك." },
    ],
  },
  { id: "development", title: "الخدمات قيد التطوير", description: "الخدمات المحجوبة ومراحل اكتمالها؛ التنبؤ والصيانة والرواتب والتوليد.", icon: Layers, choices: [] },
];

function MapCheck() {
  const [show, setShow] = useState(false);
  return (
    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="font-bold text-slate-900">خرائط Google</h3>
      <p className="my-2 text-sm text-slate-600">اعرض خريطة الرياض للتحقق من تحميلها. لا نطلب موقعك ولا نستخدم بيانات المنشآت.</p>
      <button type="button" aria-expanded={show} onClick={() => setShow(!show)}
        className="rounded-lg border border-blue-200 px-4 py-2 text-sm font-bold text-blue-800 hover:bg-blue-50">
        {show ? "إخفاء الخريطة" : "عرض خريطة الرياض"}
      </button>
      {show && <MapView className="mt-4 h-80" />}
    </section>
  );
}

export default function PlatformOwner() {
  const [search] = useSearchParams();
  const [selectedGoal, setSelectedGoal] = useState<string | null>(null);

  // التحقق من هوية مالك المنصة هو الطلب الوحيد اللازم لواجهة الدخول.
  // بقية البيانات لا تُطلب حتى يختار المالك المسار المحمي الذي يريده.
  const sessionQuery = trpc.modules.current.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const ownerScope = sessionQuery.data?.access.isPlatformOwner === true
    && sessionQuery.data?.access.shell === "PLATFORM_OWNER";

  if (sessionQuery.isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 p-8 text-center text-sm text-slate-500" dir="rtl">
        جارٍ تجهيز واجهتك الآمنة…
      </div>
    );
  }

  if (sessionQuery.isError || !ownerScope) {
    return (
      <div className="min-h-screen bg-slate-50 p-6" dir="rtl">
        <div className="mx-auto max-w-xl">
          <ErrorCard
            title="هذه منطقة مالك المنصة فقط"
            message="إدارة المؤسسة أو التطبيق لا تمنح صلاحية إدارة المنصة أو الاطلاع على مؤسسات أخرى. لم يتم طلب أو عرض بيانات متعددة المؤسسات."
          />
        </div>
      </div>
    );
  }

  if (madarBusiness && search.get("view") === "essentials") return <OwnerEssentials />;

  const activeGoal = OWNER_GOALS.find(goal => goal.id === selectedGoal) ?? null;

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="rounded-3xl bg-slate-950 p-6 text-white">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-blue-600/20 text-blue-200">
              <Shield className="h-6 w-6" />
            </span>
            <div>
              <p className="text-xs font-bold text-blue-200">مالك منصة HRB</p>
              <h1 className="mt-1 text-2xl font-black">إدارة منصة HRB</h1>
            </div>
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-300">
            إدارة المؤسسات والخدمات والتكاملات من واجهة واحدة، مع إبقاء التفاصيل التقنية خلف الكواليس.
          </p>
        </header>
        <Link
          to="/admin/agent-console"
          className="flex min-h-20 items-center gap-4 rounded-2xl bg-blue-700 p-5 text-white shadow-sm transition hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700"
        >
          <Brain aria-hidden="true" className="h-7 w-7 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-xl font-bold">تحدّث مع إلياس</span>
            <span className="mt-1 block text-sm leading-6 text-blue-100">
              ناقش العروض مع مفاوضك الشخصي، وكلّفه بتوزيع المهام ومتابعة نتائجها.
            </span>
          </span>
          <ArrowLeft aria-hidden="true" className="h-5 w-5 shrink-0" />
        </Link>
        <Link to="/admin/platform/content" className="block rounded-xl border border-blue-200 bg-white p-4 font-bold text-blue-800">تجهيز محتوى HRB — تدقيق النصوص والصور والفيديوهات</Link>
        {!activeGoal && <button type="button" onClick={() => setSelectedGoal("development")} className="w-full rounded-xl border border-blue-200 bg-white p-4 text-right font-bold text-blue-800">الخدمات قيد التطوير — محجوبة عن المستخدمين</button>}

        {!activeGoal ? (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="إدارة منصة HRB">
            {OWNER_GOALS.slice(0, 5).map(goal => {
              const Icon = goal.icon;
              return (
                <button
                  key={goal.id}
                  type="button"
                  onClick={() => setSelectedGoal(goal.id)}
                  className="min-h-40 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                >
                  <span className="grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-blue-700">
                    <Icon className="h-6 w-6" />
                  </span>
                  <h2 className="mt-4 text-lg font-black text-slate-950">{goal.title}</h2>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{goal.description}</p>
                </button>
              );
            })}
          </section>
        ) : (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <button
              type="button"
              onClick={() => setSelectedGoal(null)}
              className="inline-flex items-center gap-2 text-sm font-bold text-blue-700"
            >
              <ArrowLeft className="h-4 w-4 rotate-180" />
              العودة لإدارة المنصة
            </button>

            <h2 className="mt-5 text-xl font-black text-slate-950">{activeGoal.title}</h2>
            <p className="mt-2 text-sm text-slate-600">{activeGoal.description}</p>

            {activeGoal.id === "development" && <OwnerDevelopmentServices />}
            {activeGoal.id === "health" && <><OwnerMailCheck /><MapCheck /></>}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {activeGoal.choices.slice(0, 5).map(choice => (
                <Link
                  key={choice.to}
                  to={choice.to}
                  className="flex min-h-20 items-center justify-between rounded-2xl border border-slate-200 px-4 py-3 text-right transition hover:border-blue-300 hover:bg-blue-50/40"
                >
                  <span>
                    <span className="block font-bold text-slate-950">{choice.title}</span>
                    <span className="mt-1 block text-xs leading-5 text-slate-500">{choice.description}</span>
                  </span>
                  <ArrowLeft className="h-4 w-4 shrink-0 text-blue-600" />
                </Link>
              ))}
            </div>
          </section>
        )}

        <p className="text-center text-xs leading-6 text-slate-500">
          لا تُحمّل هذه الواجهة بيانات المؤسسات أو المراقبة مسبقًا. كل مسار لاحق يحتفظ بحماية الخادم وسجل التدقيق الخاص به.
        </p>
      </div>
    </main>
  );
}
