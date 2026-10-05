import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Boxes,
  Building2,
  Calculator,
  LayoutDashboard,
  MessageSquareText,
  PackageSearch,
  ShoppingCart,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import InstallAppButton from "@/components/InstallAppButton";
import type { ModuleCode } from "@shared/enterprise-modules";

type TemplateId =
  | "SUPERMARKET_GROCERY"
  | "SPARE_PARTS"
  | "RESTAURANT_BUFFET"
  | "WORKSHOP"
  | "LOGISTICS"
  | "GENERAL_TRADING"
  | "SERVICES_OFFICE"
  | "FACTORY"
  | "FARM_AGRICULTURE"
  | "MULTI_BRANCH_COMPANY";

type Choice = {
  path: string;
  title: string;
  requiredModule?: ModuleCode;
  requiredPermission?: string;
};

type ActionGroup = {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
  choices: readonly Choice[];
};

const ACTIVITY_LABELS: Record<TemplateId, string> = {
  SUPERMARKET_GROCERY: "تجارة تجزئة ومواد غذائية",
  SPARE_PARTS: "قطع غيار",
  RESTAURANT_BUFFET: "مطعم وضيافة",
  WORKSHOP: "ورشة وصيانة",
  LOGISTICS: "نقل ولوجستيات",
  GENERAL_TRADING: "تجارة عامة",
  SERVICES_OFFICE: "خدمات مكتبية",
  FACTORY: "تصنيع",
  FARM_AGRICULTURE: "زراعة",
  MULTI_BRANCH_COMPANY: "شركة متعددة الفروع",
};

/**
 * Presentation allow-list only. It never disables backend services or removes
 * connectors; it limits what a tenant sees after choosing its activity.
 */
const ACTIVITY_VISIBLE_MODULES: Record<TemplateId, readonly ModuleCode[]> = {
  SUPERMARKET_GROCERY: ["dashboard", "retail", "inventory", "purchasing", "accounting", "locations", "reports", "alerts", "integrations", "settings", "admin"],
  SPARE_PARTS: ["dashboard", "inventory", "purchasing", "maintenance", "logistics", "accounting", "locations", "reports", "alerts", "integrations", "settings", "admin"],
  RESTAURANT_BUFFET: ["dashboard", "retail", "inventory", "purchasing", "accounting", "locations", "reports", "alerts", "settings", "admin"],
  WORKSHOP: ["dashboard", "maintenance", "inventory", "purchasing", "accounting", "logistics", "locations", "reports", "settings", "admin"],
  LOGISTICS: ["dashboard", "logistics", "locations", "accounting", "integrations", "reports", "alerts", "settings", "admin"],
  GENERAL_TRADING: ["dashboard", "crm", "purchasing", "inventory", "accounting", "reports", "alerts", "settings", "admin"],
  SERVICES_OFFICE: ["dashboard", "office_services", "crm", "accounting", "documents", "reports", "settings", "admin"],
  FACTORY: ["dashboard", "manufacturing", "crm", "inventory", "purchasing", "accounting", "hr", "locations", "monitoring", "maintenance", "alerts", "integrations", "reports", "settings", "admin"],
  FARM_AGRICULTURE: ["dashboard", "agriculture", "inventory", "purchasing", "accounting", "locations", "reports", "settings", "admin"],
  MULTI_BRANCH_COMPANY: ["dashboard", "locations", "inventory", "accounting", "hr", "reports", "alerts", "settings", "admin"],
};

const TENANT_ACTIONS: readonly ActionGroup[] = [
  {
    id: "assistant",
    title: "وكيل HRB",
    description: "اطلب ما تريد تنفيذه أو اسأل عن الخطوة التالية.",
    icon: MessageSquareText,
    choices: [
      { path: "/advisor", title: "فتح وكيل المؤسسة", requiredModule: "dashboard", requiredPermission: "dashboard" },
      { path: "/tasks", title: "متابعة المهام والنتائج", requiredModule: "dashboard", requiredPermission: "dashboard" },
      { path: "/automation-center", title: "تشغيل أعمالي", requiredModule: "dashboard", requiredPermission: "dashboard" },
    ],
  },
  {
    id: "operate",
    title: "تشغيل النشاط",
    description: "العمليات اليومية التي تخص نشاطك فقط.",
    icon: ShoppingCart,
    choices: [
      { path: "/retail/pos", title: "المبيعات ونقطة البيع", requiredModule: "retail", requiredPermission: "retail" },
      { path: "/sectors/manufacturing", title: "الإنتاج والتصنيع", requiredModule: "manufacturing", requiredPermission: "manufacturing" },
      { path: "/sectors/agriculture", title: "تشغيل الزراعة", requiredModule: "agriculture", requiredPermission: "agriculture" },
      { path: "/projects", title: "المشاريع والتنفيذ", requiredModule: "construction", requiredPermission: "projects" },
      { path: "/logistics/shipments", title: "الشحنات والنقل", requiredModule: "logistics", requiredPermission: "fleet" },
      { path: "/sectors/maintenance", title: "الصيانة والخدمة", requiredModule: "maintenance", requiredPermission: "inventory" },
      { path: "/crm", title: "العملاء والأعمال", requiredModule: "crm", requiredPermission: "crm" },
    ],
  },
  {
    id: "supply",
    title: "المخزون والموردون",
    description: "ما تحتاجه لتوفير المواد والأصناف ومتابعتها.",
    icon: PackageSearch,
    choices: [
      { path: "/inventory/items", title: "الأصناف والمواد", requiredModule: "inventory", requiredPermission: "inventory" },
      { path: "/inventory/count", title: "الجرد", requiredModule: "inventory", requiredPermission: "inventory" },
      { path: "/warehouse/purchase-orders", title: "المشتريات والموردون", requiredModule: "purchasing", requiredPermission: "warehouse" },
      { path: "/locations/warehouses", title: "المواقع والمستودعات", requiredModule: "locations", requiredPermission: "locations" },
    ],
  },
  {
    id: "finance",
    title: "المالية والمتابعة",
    description: "الفواتير والمستحقات والتقارير المرتبطة بالنشاط.",
    icon: Calculator,
    choices: [
      { path: "/accounting/invoices", title: "الفواتير", requiredModule: "accounting", requiredPermission: "accounting" },
      { path: "/accounting/payables", title: "المستحقات", requiredModule: "accounting", requiredPermission: "accounting" },
      { path: "/accounting/receivables", title: "التحصيل", requiredModule: "accounting", requiredPermission: "accounting" },
      { path: "/reports", title: "التقارير", requiredModule: "reports", requiredPermission: "reports" },
    ],
  },
  {
    id: "people-setup",
    title: "الفريق والربط",
    description: "المستخدمون والخدمات المساندة اللازمة لنشاطك.",
    icon: Users,
    choices: [
      { path: "/hr/employees", title: "الموظفون", requiredModule: "hr", requiredPermission: "hr" },
      { path: "/integrations", title: "ربط الخدمات", requiredModule: "integrations", requiredPermission: "integrations" },
      { path: "/admin/users", title: "المستخدمون والصلاحيات", requiredModule: "admin", requiredPermission: "admin" },
      { path: "/setup/template", title: "إعداد النشاط", requiredModule: "settings", requiredPermission: "settings" },
    ],
  },
];

const PLATFORM_ACTIONS: readonly ActionGroup[] = [
  {
    id: "platform",
    title: "إدارة المنصة",
    description: "المؤسسات والخدمات والاشتراكات.",
    icon: Boxes,
    choices: [
      { path: "/admin/platform", title: "المؤسسات" },
      { path: "/admin/modules", title: "الخدمات والحزم" },
      { path: "/admin/subscription-control", title: "الاشتراكات" },
      { path: "/admin/tenants", title: "حسابات المؤسسات" },
    ],
  },
  {
    id: "operations",
    title: "تشغيل المنصة",
    description: "الحالة والجاهزية والقرارات.",
    icon: LayoutDashboard,
    choices: [
      { path: "/command", title: "مركز القيادة" },
      { path: "/admin/platform-monitor", title: "حالة المنصة" },
      { path: "/admin/readiness-overview", title: "الجاهزية" },
      { path: "/admin/activity-log", title: "السجل" },
    ],
  },
];

function asTemplateId(value: unknown): TemplateId | null {
  return typeof value === "string" && value in ACTIVITY_LABELS ? value as TemplateId : null;
}

function Loading() {
  return (
    <div className="flex min-h-64 items-center justify-center" aria-live="polite">
      <div className="text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="mt-3 text-sm text-muted-foreground">جارٍ تجهيز خدمات مؤسستك…</p>
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [selectedAction, setSelectedAction] = useState<string | null>(null);
  const access = trpc.modules.current.useQuery(undefined, { retry: 1, staleTime: 60_000 });

  const isPlatformOwner = access.data?.access.shell === "PLATFORM_OWNER"
    && access.data?.access.isPlatformOwner === true;
  const templateId = asTemplateId(access.data?.activityTemplate);
  const enabled = useMemo(() => new Set(access.data?.enabledModules ?? []), [access.data?.enabledModules]);
  const permissions = useMemo(() => new Set(access.data?.access.permissions ?? []), [access.data?.access.permissions]);
  const visibleActivityModules = useMemo(
    () => new Set<ModuleCode>(templateId ? ACTIVITY_VISIBLE_MODULES[templateId] : []),
    [templateId],
  );

  const groups = useMemo(() => {
    if (isPlatformOwner) return PLATFORM_ACTIONS;

    return TENANT_ACTIONS
      .map(group => ({
        ...group,
        choices: group.choices.filter(choice =>
          (!choice.requiredModule || (enabled.has(choice.requiredModule) && visibleActivityModules.has(choice.requiredModule)))
          && (!choice.requiredPermission || permissions.has("*") || permissions.has(choice.requiredPermission)),
        ),
      }))
      .filter(group => group.choices.length > 0);
  }, [enabled, isPlatformOwner, permissions, visibleActivityModules]);

  if (access.isLoading) return <Loading />;

  if (access.isError || !access.data) {
    return (
      <div className="p-6" dir="rtl">
        <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="font-bold text-red-900">تعذر تجهيز الواجهة بأمان</h1>
          <p className="mt-2 text-sm text-red-700">لم تُعرض أي خدمة بديلة أو افتراضية.</p>
          <button type="button" onClick={() => access.refetch()} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white">إعادة المحاولة</button>
        </div>
      </div>
    );
  }

  if (!isPlatformOwner && !templateId) {
    return (
      <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
        <section className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-blue-50 text-blue-700"><Building2 className="h-7 w-7" /></span>
          <p className="mt-5 text-sm font-bold text-blue-700">الخطوة 1 من 2</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950">أكمل بيانات مؤسستك</h1>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-7 text-slate-600">بعد تسجيل بيانات المنشأة الأساسية ستختار نشاطها، ثم تعرض HRB فقط الخدمات المناسبة لذلك النشاط والمسموح بها لحسابك.</p>
          <button type="button" onClick={() => navigate("/onboarding")} className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white">
            تسجيل بيانات المؤسسة <ArrowLeft className="h-4 w-4" />
          </button>
        </section>
      </main>
    );
  }

  const active = groups.find(group => group.id === selectedAction) ?? null;

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="rounded-3xl bg-slate-950 p-6 text-white">
          <p className="text-xs font-bold text-blue-200">{isPlatformOwner ? "مالك منصة HRB" : "HRB لإدارة أعمالك"}</p>
          <h1 className="mt-2 text-2xl font-black">{isPlatformOwner ? "ماذا تريد أن تنجز؟" : access.data.tenant.name}</h1>
          <p className="mt-2 text-sm leading-7 text-slate-200">
            {isPlatformOwner
              ? "إدارة المنصة منفصلة عن واجهة العملاء."
              : `نشاطك: ${ACTIVITY_LABELS[templateId!]}. لا تظهر هنا إلا الخدمات المرتبطة به والمسموح بها لحسابك.`}
          </p>
          {!isPlatformOwner ? <div className="mt-5"><InstallAppButton /></div> : null}
        </header>

        {!active ? (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="الخدمات الرئيسية">
            {groups.map(group => {
              const Icon = group.icon;
              return (
                <button key={group.id} type="button" onClick={() => setSelectedAction(group.id)} className="min-h-40 rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:border-blue-300 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500/30">
                  <span className="grid h-12 w-12 place-items-center rounded-xl bg-blue-50 text-blue-700"><Icon className="h-6 w-6" /></span>
                  <h2 className="mt-4 text-lg font-black text-slate-950">{group.title}</h2>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{group.description}</p>
                </button>
              );
            })}
          </section>
        ) : (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <button type="button" onClick={() => setSelectedAction(null)} className="inline-flex items-center gap-2 text-sm font-bold text-blue-700">
              <ArrowLeft className="h-4 w-4 rotate-180" />العودة
            </button>
            <h2 className="mt-5 text-xl font-black text-slate-950">{active.title}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {active.choices.map(choice => (
                <button key={choice.path} type="button" onClick={() => navigate(choice.path)} className="flex min-h-14 items-center justify-between rounded-2xl border border-slate-200 px-4 py-3 text-right font-bold text-slate-900 transition hover:border-blue-300 hover:bg-blue-50/40">
                  <span>{choice.title}</span><ArrowLeft className="h-4 w-4 text-blue-600" />
                </button>
              ))}
            </div>
          </section>
        )}

        <p className="text-center text-xs leading-6 text-slate-500">
          لا تعرض HRB خدمة لمجرد أنها موجودة في النظام؛ يجب أن تكون ضمن نشاط المؤسسة وحزمتها وصلاحية المستخدم.
        </p>
      </div>
    </main>
  );
}
