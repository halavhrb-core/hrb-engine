import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Boxes,
  Building2,
  Calculator,
  Camera,
  LayoutDashboard,
  MessageSquareText,
  PackageSearch,
  Settings,
  ShoppingCart,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import TenantOverview from "./TenantOverview";
import InstallAppButton from "@/components/InstallAppButton";
import type { ModuleCode } from "@shared/enterprise-modules";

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
    title: "تشغيل الأعمال",
    description: "العمليات اليومية التي جهزتها HRB لمؤسستك.",
    icon: ShoppingCart,
    choices: [
      { path: "/retail/pos", title: "المبيعات ونقطة البيع", requiredModule: "retail", requiredPermission: "retail" },
      { path: "/sectors/manufacturing", title: "الإنتاج", requiredModule: "manufacturing", requiredPermission: "manufacturing" },
      { path: "/sectors/agriculture", title: "الإنتاج الميداني", requiredModule: "agriculture", requiredPermission: "agriculture" },
      { path: "/logistics/shipments", title: "الشحن والتوصيل", requiredModule: "logistics", requiredPermission: "fleet" },
      { path: "/sectors/maintenance", title: "الصيانة والخدمة", requiredModule: "maintenance", requiredPermission: "inventory" },
      { path: "/inventory/spare-parts", title: "الأصناف المتخصصة", requiredModule: "inventory", requiredPermission: "inventory" },
      { path: "/locations", title: "الفروع والمواقع", requiredModule: "locations", requiredPermission: "locations" },
      { path: "/crm", title: "العملاء والمبيعات", requiredModule: "crm", requiredPermission: "crm" },
    ],
  },
  {
    id: "supply",
    title: "المخزون والموردون",
    description: "المواد والأصناف والمشتريات والمواقع.",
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
    description: "الفواتير والمستحقات والتحصيل والتقارير.",
    icon: Calculator,
    choices: [
      { path: "/accounting/invoices", title: "الفواتير", requiredModule: "accounting", requiredPermission: "accounting" },
      { path: "/accounting/payables", title: "المستحقات", requiredModule: "accounting", requiredPermission: "accounting" },
      { path: "/accounting/receivables", title: "التحصيل", requiredModule: "accounting", requiredPermission: "accounting" },
      { path: "/reports", title: "التقارير", requiredModule: "reports", requiredPermission: "reports" },
    ],
  },
  {
    id: "connections",
    title: "الربط والمراقبة",
    description: "اربط الخدمات الخارجية والموقع والكاميرات من مكان واحد.",
    icon: Camera,
    choices: [
      { path: "/integrations", title: "ربط المتجر والخدمات والتواصل", requiredModule: "integrations", requiredPermission: "integrations" },
      { path: "/monitoring", title: "الكاميرات والمراقبة", requiredModule: "monitoring", requiredPermission: "monitoring" },
      { path: "/smart-capture", title: "المسح الذكي للموقع", requiredModule: "dashboard", requiredPermission: "dashboard" },
      { path: "/sectors/ai", title: "خدمات النمو الذكية", requiredModule: "ai_services", requiredPermission: "ai_services" },
    ],
  },
  {
    id: "people",
    title: "الفريق والإعدادات",
    description: "الموظفون والمستخدمون وإعدادات المؤسسة.",
    icon: Users,
    choices: [
      { path: "/hr/employees", title: "الموظفون", requiredModule: "hr", requiredPermission: "hr" },
      { path: "/admin/users", title: "المستخدمون والصلاحيات", requiredModule: "admin", requiredPermission: "admin" },
      { path: "/settings", title: "إعدادات المؤسسة", requiredModule: "settings", requiredPermission: "settings" },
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
  const access = trpc.modules.current.useQuery(undefined, { retry: 1, refetchOnMount: "always" });

  const isPlatformOwner = access.data?.access.shell === "PLATFORM_OWNER"
    && access.data?.access.isPlatformOwner === true;
  const isConfigured = isPlatformOwner || Boolean(access.data?.activityTemplate);
  const enabled = useMemo(() => new Set(access.data?.enabledModules ?? []), [access.data?.enabledModules]);
  const permissions = useMemo(() => new Set(access.data?.access.permissions ?? []), [access.data?.access.permissions]);

  const groups = useMemo(() => {
    if (isPlatformOwner) return PLATFORM_ACTIONS;

    return TENANT_ACTIONS
      .map(group => ({
        ...group,
        choices: group.choices.filter(choice =>
          (!choice.requiredModule || enabled.has(choice.requiredModule))
          && (!choice.requiredPermission || permissions.has("*") || permissions.has(choice.requiredPermission)),
        ),
      }))
      .filter(group => group.choices.length > 0)
      .slice(0, 6);
  }, [enabled, isPlatformOwner, permissions]);

  if (access.isLoading || access.isFetching) return <Loading />;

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

  if (!isConfigured) {
    return (
      <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
        <section className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-blue-50 text-blue-700"><Building2 className="h-7 w-7" /></span>
          <p className="mt-5 text-sm font-bold text-blue-700">تهيئة المؤسسة</p>
          <h1 className="mt-2 text-2xl font-black text-slate-950">أكمل بيانات مؤسستك</h1>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-7 text-slate-600">اكتب اسم المؤسسة ووصف عملها، وستجهز HRB الخدمات المناسبة تلقائياً دون اختيار قطاع أو قالب.</p>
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
          <h1 className="mt-2 text-2xl font-black">{isPlatformOwner ? "إدارة منصة HRB" : access.data.tenant.name}</h1>
          <p className="mt-2 text-sm leading-7 text-slate-200">
            {isPlatformOwner
              ? "إدارة المنصة منفصلة عن واجهة العملاء."
              : "تظهر هنا فقط الخدمات المفعلة لمؤسستك والمسموح بها لحسابك."}
          </p>
          {!isPlatformOwner ? <div className="mt-5"><InstallAppButton /></div> : null}
        </header>

        {!active ? (
          <>
            {!isPlatformOwner && access.data.tenant.id && enabled.has("dashboard")
              && (permissions.has("*") || permissions.has("dashboard"))
              && <TenantOverview key={access.data.tenant.id} scope={access.data.tenant.id} />}
            <p className="text-sm font-semibold text-slate-600">اختر ما تريد إنجازه داخل مؤسستك.</p>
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
          </>
        ) : (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <button type="button" onClick={() => setSelectedAction(null)} className="inline-flex items-center gap-2 text-sm font-bold text-blue-700">
              <ArrowLeft className="h-4 w-4 rotate-180" />العودة
            </button>
            <h2 className="mt-5 text-xl font-black text-slate-950">{active.title}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {active.choices.slice(0, 5).map(choice => (
                <button key={choice.path} type="button" onClick={() => navigate(choice.path)} className="flex min-h-14 items-center justify-between rounded-2xl border border-slate-200 px-4 py-3 text-right font-bold text-slate-900 transition hover:border-blue-300 hover:bg-blue-50/40">
                  <span>{choice.title}</span><ArrowLeft className="h-4 w-4 text-blue-600" />
                </button>
              ))}
            </div>
          </section>
        )}

        <p className="text-center text-xs leading-6 text-slate-500">
          تعرض HRB الوظائف المفعلة فقط؛ الإضافات غير المطلوبة تبقى خارج واجهة مؤسستك حتى تصبح لازمة للعمل.
        </p>
      </div>
    </main>
  );
}
