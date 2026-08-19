import { useNavigate } from "react-router-dom";
import { Activity, Brain, ChevronLeft, ExternalLink, Plug, ShieldCheck } from "lucide-react";

type IntegrationEntry = {
  id: string;
  name: string;
  description: string;
  route: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
};

const ENTRIES: readonly IntegrationEntry[] = [
  {
    id: "runtime",
    name: "حالة التكاملات التشغيلية",
    description: "افتح السجل التشغيلي الذي يعرض الموصلات المتاحة دون افتراض أنها متصلة.",
    route: "/integrations",
    icon: Plug,
  },
  {
    id: "microsoft",
    name: "Microsoft OAuth",
    description: "الإعداد والتحقق يتمان من صفحة الربط المخصصة وبصلاحيات الخادم.",
    route: "/settings/microsoft-oauth",
    icon: ExternalLink,
  },
  {
    id: "ai",
    name: "مزوّدو الذكاء الاصطناعي",
    description: "مفاتيح المزوّدين وحوكمتها معزولة على الخادم ولا تُحفظ في المتصفح.",
    route: "/settings/ai-providers",
    icon: Brain,
  },
  {
    id: "activity",
    name: "سجل النشاط",
    description: "راجع أثر التغييرات والمحاولات بدل الاعتماد على شارات حالة ثابتة.",
    route: "/settings/activity-log",
    icon: Activity,
  },
] as const;

export default function IntegrationsSector() {
  const navigate = useNavigate();

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6" dir="rtl">
      <header>
        <p className="text-sm font-semibold text-teal-700">مركز التكاملات</p>
        <h1 className="mt-1 text-2xl font-extrabold text-gray-950">التكاملات والإعدادات الخارجية</h1>
        <p className="mt-2 text-sm leading-6 text-gray-500">
          لا تعرض هذه الصفحة أي خدمة على أنها «نشطة» ما لم يأتِ التحقق من مصدر تشغيلي. اختر المسار المطلوب لمراجعة الحالة أو الإعداد الفعلي.
        </p>
      </header>

      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <p>التكاملات الخارجية مستقلة عن سلامة النواة. تعطل مزوّد خارجي يجب أن يظهر كحالة متدهورة واضحة، لا كنجاح وهمي ولا كتعطيل لبقية وظائف HRB.</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {ENTRIES.map((entry) => {
          const Icon = entry.icon;
          return (
            <button
              type="button"
              key={entry.id}
              onClick={() => navigate(entry.route)}
              className="flex min-h-36 items-start gap-3 rounded-2xl border border-gray-200 bg-white p-4 text-right shadow-sm transition hover:border-teal-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700"><Icon size={20} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-gray-900">{entry.name}</span>
                <span className="mt-1 block text-xs leading-5 text-gray-500">{entry.description}</span>
              </span>
              <ChevronLeft size={17} className="mt-1 shrink-0 text-gray-400" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
