import { useLocation, useNavigate } from "react-router-dom";
import SectorLayout from "@/components/SectorLayout";
import {
  BarChart3,
  Brain,
  FileText,
  LockKeyhole,
  MessageSquare,
  Scale,
  Settings,
  ShoppingCart,
  Truck,
  Users,
} from "lucide-react";
import AISettingsPage from "@/pages/AISettingsPage";

const NAV_ITEMS = [
  { path: "/sectors/ai", label: "مركز AI", icon: Brain },
  { path: "/sectors/ai/assistant", label: "المساعد العام", icon: MessageSquare },
  { path: "/sectors/ai/logistics", label: "مساعد اللوجستيات", icon: Truck },
  { path: "/sectors/ai/accounting", label: "مساعد المحاسبة", icon: BarChart3 },
  { path: "/sectors/ai/legal", label: "المساعد القانوني", icon: Scale },
  { path: "/sectors/ai/hr", label: "مساعد الموارد البشرية", icon: Users },
  { path: "/sectors/ai/sales", label: "مساعد المبيعات", icon: ShoppingCart },
  { path: "/sectors/ai/reports", label: "مساعد التقارير", icon: FileText },
  { path: "/sectors/ai/settings", label: "حوكمة المزوّدين", icon: Settings },
];

const ASSISTANTS = [
  { id: "logistics", label: "مساعد اللوجستيات", icon: Truck, color: "from-blue-500 to-blue-700", description: "الشحنات والأسطول والسائقون والرحلات" },
  { id: "accounting", label: "مساعد المحاسبة", icon: BarChart3, color: "from-amber-500 to-amber-700", description: "القيود والتقارير المالية ومتطلبات ZATCA" },
  { id: "legal", label: "المساعد القانوني", icon: Scale, color: "from-purple-500 to-purple-700", description: "العقود والالتزامات النظامية" },
  { id: "hr", label: "مساعد الموارد البشرية", icon: Users, color: "from-green-500 to-green-700", description: "العمل والرواتب والتوظيف" },
  { id: "sales", label: "مساعد المبيعات", icon: ShoppingCart, color: "from-rose-500 to-rose-700", description: "العروض والعملاء والفرص" },
  { id: "reports", label: "مساعد التقارير", icon: FileText, color: "from-teal-500 to-teal-700", description: "قراءة التقارير ومؤشرات الأداء" },
] as const;

type AssistantId = (typeof ASSISTANTS)[number]["id"];

function findAssistant(pathname: string): (typeof ASSISTANTS)[number] | undefined {
  const id = pathname.replace("/sectors/ai/", "") as AssistantId;
  return ASSISTANTS.find(assistant => assistant.id === id);
}

function GovernedAssistant({ assistant }: { assistant: (typeof ASSISTANTS)[number] }) {
  const navigate = useNavigate();
  const Icon = assistant.icon;

  return (
    <div className="mx-auto max-w-2xl space-y-5" dir="rtl">
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-start gap-3">
          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${assistant.color}`}>
            <Icon className="h-5 w-5 text-white" />
          </div>
          <div>
            <h2 className="font-bold text-foreground">{assistant.label}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{assistant.description}</p>
          </div>
        </div>
      </div>

      <section className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-5">
        <div className="flex gap-3">
          <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <h3 className="font-bold text-foreground">المحادثة التشغيلية محكومة قبل التفعيل</h3>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              لم تُرسل هذه الشاشة أي رسالة أو سياق تشغيل إلى نموذج خارجي. كان مسار التنفيذ التاريخي غير معزول بالمستأجر، ولذلك يبقى مغلقاً حتى اكتمال طبقة مزوّد محكومة وسجل استخدام وموافقات مناسبة.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate("/settings/ai-providers")}
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
        >
          <Settings size={17} />
          مراجعة حوكمة المزوّدين
        </button>
      </section>
    </div>
  );
}

function AIOverview() {
  const navigate = useNavigate();
  return (
    <div className="space-y-6" dir="rtl">
      <div>
        <h1 className="text-2xl font-bold text-foreground">مركز الذكاء الاصطناعي</h1>
        <p className="mt-1 text-sm text-muted-foreground">مساعدات متخصصة تُفتح فقط عبر طبقة مزودين معزولة وخاضعة للحوكمة.</p>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        {ASSISTANTS.map(assistant => {
          const Icon = assistant.icon;
          return (
            <button
              key={assistant.id}
              type="button"
              onClick={() => navigate(`/sectors/ai/${assistant.id}`)}
              className="group rounded-2xl border border-border bg-card p-5 text-right transition-all hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <div className={`mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${assistant.color}`}>
                <Icon className="h-5 w-5 text-white" />
              </div>
              <h3 className="text-sm font-bold text-foreground">{assistant.label}</h3>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">{assistant.description}</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-amber-600"><LockKeyhole size={12} /> تحت الحوكمة</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function AISector() {
  const location = useLocation();
  const assistant = findAssistant(location.pathname);
  const content = location.pathname === "/sectors/ai/settings"
    ? <AISettingsPage />
    : assistant
      ? <GovernedAssistant assistant={assistant} />
      : <AIOverview />;

  return (
    <SectorLayout sectorName="مركز الذكاء الاصطناعي" sectorColor="from-violet-600 to-violet-800" navItems={NAV_ITEMS} sectorIcon={Brain}>
      {content}
    </SectorLayout>
  );
}
