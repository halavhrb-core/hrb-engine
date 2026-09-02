import {
  Activity,
  Boxes,
  Calculator,
  FileUp,
  Gauge,
  LayoutDashboard,
  PackageSearch,
  Radar,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import type { ModuleCode } from "@shared/enterprise-modules";

type Area = {
  path: string;
  title: string;
  description: string;
  icon: React.ElementType;
  requiredModule?: ModuleCode;
};

const PLATFORM_AREAS: readonly Area[] = [
  { path: "/command", title: "مركز القيادة السيادي", description: "إدارة تشغيل HRB ومتابعة القرارات والأتمتة المركزية.", icon: LayoutDashboard },
  { path: "/admin/platform", title: "إدارة منصة HRB", description: "حالة المنصة والاشتراكات ونطاقات التحكم العامة.", icon: ShieldCheck },
  { path: "/admin/tenants", title: "المؤسسات المشتركة", description: "إدارة المؤسسات دون الدخول ضمن بياناتها التشغيلية.", icon: Store },
  { path: "/admin/modules", title: "الحزم والقطاعات", description: "تحديد حزم كل مؤسسة بصورة صريحة ومسجلة.", icon: Boxes },
  { path: "/admin/platform-monitor", title: "مراقب المنصة", description: "متابعة الخدمات والعوائق وأدلة التشغيل.", icon: Radar },
  { path: "/admin/readiness-overview", title: "جاهزية المنصة", description: "بوابات الأمان والنشر والتكامل قبل الاعتماد.", icon: Gauge },
];

const TENANT_AREAS: readonly Area[] = [
  { path: "/dashboard", title: "لوحة المؤسسة", description: "المؤشرات والمهام الخاصة بهذه المؤسسة فقط.", icon: LayoutDashboard, requiredModule: "dashboard" },
  { path: "/retail", title: "إدارة السوبرماركت", description: "المتجر ونقاط البيع والمنتجات والعملاء والتقارير.", icon: Store, requiredModule: "retail" },
  { path: "/retail/operations", title: "العمليات والموافقات", description: "المشتريات والاستلام والمطابقة والقرارات التشغيلية.", icon: ShoppingCart, requiredModule: "retail" },
  { path: "/inventory", title: "المخزون والأصناف", description: "الأصناف والحركات والجرد والمستودعات.", icon: PackageSearch, requiredModule: "inventory" },
  { path: "/warehouse/purchase-orders", title: "المشتريات والموردون", description: "طلبات الشراء والاستلام وربط الموردين.", icon: ShoppingCart, requiredModule: "purchasing" },
  { path: "/accounting", title: "المحاسبة والمالية", description: "الحسابات والفواتير والتقارير المالية للمؤسسة.", icon: Calculator, requiredModule: "accounting" },
  { path: "/admin/users", title: "المستخدمون", description: "موظفو المؤسسة وحساباتهم دون مستخدمي HRB أو المؤسسات الأخرى.", icon: Users, requiredModule: "admin" },
  { path: "/admin/roles", title: "الأدوار والصلاحيات", description: "توزيع صلاحيات العاملين داخل المؤسسة فقط.", icon: ShieldCheck, requiredModule: "admin" },
  { path: "/admin/audit-log", title: "سجل تدقيق المؤسسة", description: "مراجعة العمليات المسجلة داخل نطاق المؤسسة.", icon: Activity, requiredModule: "admin" },
  { path: "/setup/template", title: "إعداد نشاط السوبرماركت", description: "تطبيق قالب القطاع وتحديد الفروع والمستودعات ونقاط البيع.", icon: Settings, requiredModule: "settings" },
  { path: "/onboarding/data", title: "ربط واستيراد البيانات", description: "رفع أو ربط البيانات بعد بوابات الاعتماد والعزل.", icon: FileUp, requiredModule: "settings" },
];

function Loading() {
  return (
    <div className="flex min-h-64 items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const access = trpc.modules.current.useQuery(undefined, {
    retry: 1,
    staleTime: 60_000,
  });

  if (access.isLoading) return <Loading />;

  if (access.isError || !access.data) {
    return (
      <div className="p-6" dir="rtl">
        <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="font-bold text-red-900">تعذر التحقق من نطاق الحساب</h1>
          <p className="mt-2 text-sm leading-6 text-red-700">
            لم تُفتح لوحة الإدارة احترازيًا، ولم تُعرض أي بيانات.
          </p>
          <button type="button" onClick={() => access.refetch()} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white">
            إعادة التحقق
          </button>
        </div>
      </div>
    );
  }

  const isPlatformOwner = access.data.access.shell === "PLATFORM_OWNER"
    && access.data.access.isPlatformOwner === true;
  const enabled = new Set(access.data.enabledModules);
  const areas = isPlatformOwner
    ? PLATFORM_AREAS
    : TENANT_AREAS.filter(area => !area.requiredModule || enabled.has(area.requiredModule));

  return (
    <div className="space-y-6 p-4 md:p-6" dir="rtl">
      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-primary">
              {isPlatformOwner ? "نطاق مالك منصة HRB" : "نطاق المؤسسة المشتركة"}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-foreground">
              {isPlatformOwner ? "التحكم السيادي بالمنصة" : access.data.tenant.name}
            </h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              {isPlatformOwner
                ? "هذه الأدوات خاصة بمالك HRB ولا تظهر لمديري المؤسسات."
                : "كل البيانات والإدارة والصلاحيات في هذه الشاشة مقيدة بمؤسستك ولا تكشف تشغيل HRB أو أي مؤسسة أخرى."}
            </p>
          </div>
          <span className="rounded-full border border-primary/20 bg-primary/5 px-3 py-1.5 text-xs font-bold text-primary">
            {isPlatformOwner ? "PLATFORM OWNER" : "TENANT ADMIN"}
          </span>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {areas.map(area => {
          const Icon = area.icon;
          return (
            <button
              key={area.path}
              type="button"
              onClick={() => navigate(area.path)}
              className="min-h-36 rounded-2xl border border-border bg-card p-5 text-right shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-primary/30"
            >
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="font-bold text-foreground">{area.title}</h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{area.description}</p>
            </button>
          );
        })}
      </div>

      {!isPlatformOwner && !enabled.has("retail") ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-900">
          حزمة السوبرماركت لم تُطبق بعد. افتح «إعداد نشاط السوبرماركت»، واختر قالب السوبرماركت ثم طبّقه؛ ستظهر أقسام المتجر ونقاط البيع تلقائيًا بعد تسجيل القرار.
        </div>
      ) : null}
    </div>
  );
}
