/**
 * Tenant capability hub.
 *
 * Only services enabled for the current tenant and permitted for the current
 * user are rendered. Disabled or unrelated sectors are intentionally absent
 * from the customer surface; discovery and package management belong to the
 * platform-owner control plane.
 */
import { useNavigate } from "react-router-dom";
import {
  BarChart3,
  Brain,
  Building2,
  Camera,
  ChevronLeft,
  FileText,
  LayoutDashboard,
  Loader2,
  Package,
  ShoppingCart,
  Truck,
  Users,
  Wrench,
  Zap,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import type { ModuleCode } from "@shared/enterprise-modules";

type SectorCard = {
  id: string;
  label: string;
  desc: string;
  icon: React.ElementType;
  path: string;
  moduleCode: ModuleCode;
  permission: string;
};

const SECTORS: readonly SectorCard[] = [
  { id: "logistics", label: "اللوجستيات", desc: "إدارة الأسطول والشحنات والسائقين والرحلات", icon: Truck, path: "/sectors/logistics", moduleCode: "logistics", permission: "fleet" },
  { id: "hr", label: "الموارد البشرية", desc: "الموظفون والرواتب والحضور والتوظيف", icon: Users, path: "/sectors/hr", moduleCode: "hr", permission: "hr" },
  { id: "accounting", label: "المحاسبة والمالية", desc: "الدفاتر والقيود والفواتير والتقارير", icon: BarChart3, path: "/sectors/accounting", moduleCode: "accounting", permission: "accounting" },
  { id: "retail", label: "التجزئة ونقاط البيع", desc: "المبيعات والمنتجات والفواتير والعملاء", icon: ShoppingCart, path: "/sectors/retail", moduleCode: "retail", permission: "retail" },
  { id: "inventory", label: "المستودعات والمخزون", desc: "الأصناف والحركات والجرد والمشتريات", icon: Package, path: "/sectors/inventory", moduleCode: "inventory", permission: "inventory" },
  { id: "projects", label: "المشاريع والمقاولات", desc: "الكميات والجداول والمطالبات والجودة", icon: Building2, path: "/sectors/projects", moduleCode: "construction", permission: "projects" },
  { id: "crm", label: "إدارة العلاقات", desc: "العملاء والعروض والعقود والشكاوى", icon: FileText, path: "/sectors/crm", moduleCode: "crm", permission: "crm" },
  { id: "monitoring", label: "المراقبة والأمن", desc: "الكاميرات والحساسات والمراقبة التشغيلية", icon: Camera, path: "/sectors/monitoring", moduleCode: "monitoring", permission: "monitoring" },
  { id: "ai", label: "خدمات النمو الذكية", desc: "خدمات ذكاء اصطناعي مفعلة للمؤسسة وفق الحزمة", icon: Brain, path: "/sectors/ai", moduleCode: "ai_services", permission: "ai_services" },
  { id: "integrations", label: "التكاملات", desc: "التكاملات التي فُعّلت لهذه المؤسسة فقط", icon: Zap, path: "/sectors/integrations", moduleCode: "integrations", permission: "integrations" },
  { id: "maintenance", label: "الصيانة والأصول", desc: "الصيانة والأصول وقطع الغيار المرتبطة بالنشاط", icon: Wrench, path: "/sectors/maintenance", moduleCode: "maintenance", permission: "inventory" },
];

export default function SectorHub() {
  const navigate = useNavigate();
  const modulesQuery = trpc.modules.current.useQuery(undefined, {
    staleTime: 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });

  const moduleData = modulesQuery.data;
  const enabled = moduleData?.enabledModules ?? [];
  const permissions = moduleData?.access.permissions ?? [];

  const availableSectors = SECTORS.filter(
    sector => enabled.includes(sector.moduleCode) && permissions.includes(sector.permission),
  );

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary">
              <Zap className="h-5 w-5 text-primary-foreground" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight text-foreground">{moduleData?.tenant.name || "HRB"}</p>
              <p className="text-xs text-muted-foreground">الخدمات المفعلة للمؤسسة</p>
            </div>
          </div>
          <button type="button" onClick={() => navigate("/dashboard")} className="flex min-h-10 items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
            <LayoutDashboard size={16} />
            <span className="hidden sm:inline">مركز القيادة</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-8">
          <h1 className="mb-2 text-3xl font-bold text-foreground">خدمات مؤسستك</h1>
          <p className="text-muted-foreground">لا تظهر هنا إلا الخدمات المفعلة للمؤسسة والتي يملك حسابك صلاحية استخدامها.</p>
        </div>

        <button type="button" onClick={() => navigate("/dashboard")} className="group mb-6 flex w-full items-center gap-4 rounded-2xl border border-primary/30 bg-primary/5 p-5 text-right">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary">
            <LayoutDashboard className="h-6 w-6 text-primary-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold text-foreground">مركز القيادة</h2>
            <p className="mt-1 text-sm text-muted-foreground">المؤشرات والمهام وحالة التشغيل</p>
          </div>
          <ChevronLeft className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>

        {modulesQuery.isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : modulesQuery.isError ? (
          <section className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
            <h3 className="font-bold text-red-800">تعذر تحميل صلاحيات المؤسسة</h3>
            <p className="mt-1 text-sm text-red-600">لم تُعرض أي خدمة افتراضيًا.</p>
            <button type="button" onClick={() => modulesQuery.refetch()} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white">إعادة المحاولة</button>
          </section>
        ) : availableSectors.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {availableSectors.map(sector => {
              const Icon = sector.icon;
              return (
                <button type="button" key={sector.id} onClick={() => navigate(sector.path)} className="group min-h-44 rounded-2xl border border-border bg-card p-5 text-right transition hover:border-primary/40 hover:shadow-md">
                  <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></div>
                  <h3 className="mb-1 text-sm font-bold text-foreground">{sector.label}</h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">{sector.desc}</p>
                </button>
              );
            })}
          </div>
        ) : (
          <section className="rounded-2xl border border-border bg-card p-8 text-center">
            <Package className="mx-auto mb-3 h-10 w-10 text-muted-foreground/30" />
            <h3 className="font-bold text-foreground">لا توجد خدمات مفعلة لهذا الحساب</h3>
            <p className="mt-1 text-sm text-muted-foreground">يظهر هنا فقط ما اعتمدته المؤسسة ضمن حزمها وصلاحيات المستخدم.</p>
          </section>
        )}
      </main>
    </div>
  );
}
