import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Boxes,
  Calculator,
  LayoutDashboard,
  PackageSearch,
  Settings,
  ShoppingCart,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import type { ModuleCode } from "@shared/enterprise-modules";

type Choice = {
  path: string;
  title: string;
  requiredModule?: ModuleCode;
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
    id: "today",
    title: "عمل اليوم",
    description: "البيع والطلبات والعمليات الجارية.",
    icon: ShoppingCart,
    choices: [
      { path: "/retail/pos", title: "فتح نقطة البيع", requiredModule: "retail" },
      { path: "/retail/operations", title: "الموافقات والاستلام", requiredModule: "retail" },
      { path: "/tasks", title: "مهامي الحالية", requiredModule: "dashboard" },
      { path: "/alerts", title: "التنبيهات المهمة", requiredModule: "alerts" },
    ],
  },
  {
    id: "inventory",
    title: "المخزون",
    description: "الجرد والنواقص والحركات والمشتريات.",
    icon: PackageSearch,
    choices: [
      { path: "/inventory/items", title: "الأصناف", requiredModule: "inventory" },
      { path: "/inventory/count", title: "بدء جرد", requiredModule: "inventory" },
      { path: "/inventory/movements", title: "حركات المخزون", requiredModule: "inventory" },
      { path: "/warehouse/purchase-orders", title: "طلبات الشراء", requiredModule: "purchasing" },
      { path: "/inventory/dead-stock", title: "الراكد والنواقص", requiredModule: "inventory" },
    ],
  },
  {
    id: "finance",
    title: "المالية",
    description: "الفواتير والمستحقات والتقارير.",
    icon: Calculator,
    choices: [
      { path: "/accounting/invoices", title: "الفواتير", requiredModule: "accounting" },
      { path: "/accounting/payables", title: "المبالغ المستحقة", requiredModule: "accounting" },
      { path: "/accounting/receivables", title: "التحصيل", requiredModule: "accounting" },
      { path: "/accounting/reports", title: "التقارير المالية", requiredModule: "accounting" },
      { path: "/accounting", title: "المحاسبة", requiredModule: "accounting" },
    ],
  },
  {
    id: "people",
    title: "الفريق",
    description: "الموظفون والدوام والرواتب والصلاحيات.",
    icon: Users,
    choices: [
      { path: "/hr/employees", title: "الموظفون", requiredModule: "hr" },
      { path: "/hr/attendance", title: "الحضور", requiredModule: "hr" },
      { path: "/hr/payroll", title: "الرواتب", requiredModule: "hr" },
      { path: "/hr/leaves", title: "الإجازات", requiredModule: "hr" },
      { path: "/admin/roles", title: "الصلاحيات", requiredModule: "admin" },
    ],
  },
  {
    id: "setup",
    title: "إعداد المؤسسة",
    description: "الفروع والخدمات والربط والمستخدمون.",
    icon: Settings,
    choices: [
      { path: "/setup/template", title: "تجهيز النشاط", requiredModule: "settings" },
      { path: "/locations/branches", title: "الفروع", requiredModule: "locations" },
      { path: "/locations/warehouses", title: "المستودعات", requiredModule: "locations" },
      { path: "/admin/users", title: "المستخدمون", requiredModule: "admin" },
      { path: "/integrations", title: "الربط الخارجي", requiredModule: "integrations" },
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
        <p className="mt-3 text-sm text-muted-foreground">جارٍ تجهيز واجهتك الآمنة…</p>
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
  const enabled = useMemo(() => new Set(access.data?.enabledModules ?? []), [access.data?.enabledModules]);
  const groups = useMemo(() => {
    const source = isPlatformOwner ? PLATFORM_ACTIONS : TENANT_ACTIONS;
    return source
      .map(group => ({
        ...group,
        choices: group.choices.filter(choice => !choice.requiredModule || enabled.has(choice.requiredModule)),
      }))
      .filter(group => group.choices.length > 0)
      .slice(0, 5);
  }, [enabled, isPlatformOwner]);

  if (access.isLoading) return <Loading />;

  if (access.isError || !access.data) {
    return (
      <div className="p-6" dir="rtl">
        <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="font-bold text-red-900">تعذر تجهيز الواجهة بأمان</h1>
          <p className="mt-2 text-sm text-red-700">لم تُعرض أي بيانات أو صلاحيات بديلة.</p>
          <button type="button" onClick={() => access.refetch()} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white">إعادة المحاولة</button>
        </div>
      </div>
    );
  }

  const active = groups.find(group => group.id === selectedAction) ?? null;

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="rounded-3xl bg-slate-950 p-6 text-white">
          <p className="text-xs font-bold text-blue-200">{isPlatformOwner ? "مالك منصة HRB" : "مالك المنشأة"}</p>
          <h1 className="mt-2 text-2xl font-black">{isPlatformOwner ? "ماذا تريد أن تنجز؟" : access.data.tenant.name}</h1>
          <p className="mt-2 text-sm text-slate-300">اضغط هدفًا واحدًا؛ ستظهر الخيارات المرتبطة به فقط.</p>
        </header>

        {!active ? (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="الأهداف الرئيسية">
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
              <ArrowLeft className="h-4 w-4 rotate-180" />العودة للأهداف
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
          تظهر الخيارات حسب الحزمة والصلاحية المثبتة من الخادم. التفاصيل التقنية محفوظة في سجل التدقيق ولا تعيق العمل اليومي.
        </p>
      </div>
    </main>
  );
}
