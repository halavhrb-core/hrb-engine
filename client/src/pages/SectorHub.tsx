/**
 * SectorHub — server-authoritative sector chooser.
 *
 * A card is clickable only when both the tenant package and the user's RBAC
 * permission allow it. Unavailable cards stay visible with the reason, so users
 * do not waste time guessing whether a capability exists or disappeared.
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
  Settings,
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
  color: string;
  accent: string;
  path: string;
  moduleCode: ModuleCode;
  permission: string;
};

const SECTORS: readonly SectorCard[] = [
  {
    id: "logistics",
    label: "اللوجستيات",
    desc: "إدارة الأسطول والشحنات والسائقين والرحلات",
    icon: Truck,
    color: "from-blue-600 to-blue-800",
    accent: "border-blue-500/30 hover:border-blue-500",
    path: "/sectors/logistics",
    moduleCode: "logistics",
    permission: "fleet",
  },
  {
    id: "hr",
    label: "الموارد البشرية",
    desc: "الموظفون، الرواتب، الحضور، التوظيف",
    icon: Users,
    color: "from-purple-600 to-purple-800",
    accent: "border-purple-500/30 hover:border-purple-500",
    path: "/sectors/hr",
    moduleCode: "hr",
    permission: "hr",
  },
  {
    id: "accounting",
    label: "المحاسبة والمالية",
    desc: "دفتر الأستاذ، القيود، ZATCA، الميزانية",
    icon: BarChart3,
    color: "from-amber-600 to-amber-800",
    accent: "border-amber-500/30 hover:border-amber-500",
    path: "/sectors/accounting",
    moduleCode: "accounting",
    permission: "accounting",
  },
  {
    id: "retail",
    label: "التجزئة والسوبرماركت",
    desc: "نقاط البيع، المنتجات، الفواتير، العملاء",
    icon: ShoppingCart,
    color: "from-green-600 to-green-800",
    accent: "border-green-500/30 hover:border-green-500",
    path: "/sectors/retail",
    moduleCode: "retail",
    permission: "retail",
  },
  {
    id: "inventory",
    label: "المستودعات والمخزون",
    desc: "إدارة المخزون، الحركات، قطع الغيار",
    icon: Package,
    color: "from-cyan-600 to-cyan-800",
    accent: "border-cyan-500/30 hover:border-cyan-500",
    path: "/sectors/inventory",
    moduleCode: "inventory",
    permission: "inventory",
  },
  {
    id: "projects",
    label: "المشاريع والمقاولات",
    desc: "BOQ، الجداول الزمنية، المطالبات، الجودة",
    icon: Building2,
    color: "from-orange-600 to-orange-800",
    accent: "border-orange-500/30 hover:border-orange-500",
    path: "/sectors/projects",
    moduleCode: "construction",
    permission: "projects",
  },
  {
    id: "crm",
    label: "إدارة العلاقات",
    desc: "العملاء، العروض، العقود، الشكاوى",
    icon: FileText,
    color: "from-rose-600 to-rose-800",
    accent: "border-rose-500/30 hover:border-rose-500",
    path: "/sectors/crm",
    moduleCode: "crm",
    permission: "crm",
  },
  {
    id: "monitoring",
    label: "المراقبة والأمن",
    desc: "الكاميرات، الحساسات، مراقبة البضائع",
    icon: Camera,
    color: "from-slate-600 to-slate-800",
    accent: "border-slate-500/30 hover:border-slate-500",
    path: "/sectors/monitoring",
    moduleCode: "monitoring",
    permission: "monitoring",
  },
  {
    id: "ai",
    label: "خدمات النمو الذكية",
    desc: "دراسات السوق والعملاء والنمو والتسويق والمحتوى والتطوير عبر أزرار عملية بلا دردشة",
    icon: Brain,
    color: "from-violet-600 to-violet-800",
    accent: "border-violet-500/30 hover:border-violet-500",
    path: "/sectors/ai",
    moduleCode: "ai_services",
    permission: "ai_services",
  },
  {
    id: "integrations",
    label: "التكاملات",
    desc: "ZATCA، هيئة النقل، n8n، Microsoft، APIs",
    icon: Zap,
    color: "from-teal-600 to-teal-800",
    accent: "border-teal-500/30 hover:border-teal-500",
    path: "/sectors/integrations",
    moduleCode: "integrations",
    permission: "integrations",
  },
  {
    id: "maintenance",
    label: "الصيانة والأصول",
    desc: "قطع الغيار، الأصول الثابتة، التقارير",
    icon: Wrench,
    color: "from-yellow-600 to-yellow-800",
    accent: "border-yellow-500/30 hover:border-yellow-500",
    path: "/sectors/maintenance",
    moduleCode: "maintenance",
    permission: "inventory",
  },
  {
    id: "admin",
    label: "إدارة النظام",
    desc: "المستخدمون، الصلاحيات، الإعدادات، الأمن",
    icon: Settings,
    color: "from-gray-600 to-gray-800",
    accent: "border-gray-500/30 hover:border-gray-500",
    path: "/admin/platform",
    moduleCode: "admin",
    permission: "admin",
  },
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

  const isAvailable = (sector: SectorCard) =>
    enabled.includes(sector.moduleCode) && permissions.includes(sector.permission);

  const availableSectors = SECTORS.filter(isAvailable);
  const unavailableSectors = SECTORS.filter(sector => !isAvailable(sector));

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700">
              <Zap className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight text-foreground">{moduleData?.tenant.name || "HRB Engine"}</p>
              <p className="text-xs text-muted-foreground">Enterprise Business OS</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="flex min-h-10 items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-sm font-medium text-primary transition-colors hover:bg-primary/20"
          >
            <LayoutDashboard size={16} />
            <span className="hidden sm:inline">مركز القيادة</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="mb-8">
          <h1 className="mb-2 text-3xl font-bold text-foreground">اختر القطاع</h1>
          <p className="text-muted-foreground">تظهر الوظائف المتاحة لحسابك بوضوح، وتبقى غير المتاحة مبيّنة مع السبب.</p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/dashboard")}
          className="group mb-6 flex w-full items-center gap-4 rounded-2xl border border-primary/30 bg-primary/5 p-5 text-right transition-all hover:bg-primary/10 focus:outline-none focus:ring-2 focus:ring-primary/40"
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600">
            <LayoutDashboard className="h-6 w-6 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold text-foreground">مركز القيادة</h2>
            <p className="mt-1 text-sm text-muted-foreground">المؤشرات والمهام وحالة التشغيل</p>
          </div>
          <ChevronLeft className="h-5 w-5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary" />
        </button>

        {modulesQuery.isLoading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : modulesQuery.isError ? (
          <section className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
            <h3 className="font-bold text-red-800">تعذر تحميل صلاحيات المؤسسة</h3>
            <p className="mt-1 text-sm text-red-600">لم تُفتح أي بطاقة افتراضيًا.</p>
            <button type="button" onClick={() => modulesQuery.refetch()} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white">إعادة المحاولة</button>
          </section>
        ) : (
          <>
            {availableSectors.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {availableSectors.map(sector => {
                  const Icon = sector.icon;
                  return (
                    <button
                      type="button"
                      key={sector.id}
                      onClick={() => navigate(sector.path)}
                      className={`group min-h-48 rounded-2xl border bg-card p-5 text-right transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-primary/40 ${sector.accent}`}
                    >
                      <div className="mb-4 flex items-start justify-between">
                        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${sector.color}`}><Icon className="h-5 w-5 text-white" /></div>
                        <span className="rounded-full bg-green-500/10 px-2 py-0.5 text-xs text-green-600">متاح</span>
                      </div>
                      <h3 className="mb-1 text-sm font-bold text-foreground">{sector.label}</h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">{sector.desc}</p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <section className="rounded-2xl border border-border bg-card p-8 text-center">
                <Package className="mx-auto mb-3 h-10 w-10 text-muted-foreground/30" />
                <h3 className="font-bold text-foreground">لا توجد قطاعات متاحة</h3>
                <p className="mt-1 text-sm text-muted-foreground">لا توجد حزمة مفعلة يملك حسابك صلاحيتها.</p>
              </section>
            )}

            {unavailableSectors.length > 0 && (
              <div className="mt-10">
                <h2 className="mb-4 text-sm font-semibold text-muted-foreground">غير متاح لحسابك ({unavailableSectors.length})</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {unavailableSectors.map(sector => {
                    const Icon = sector.icon;
                    const reason = !enabled.includes(sector.moduleCode)
                      ? "الحزمة غير مفعلة للمؤسسة"
                      : "الحساب لا يملك الصلاحية المطلوبة";
                    return (
                      <div key={sector.id} className="rounded-2xl border border-border bg-card/50 p-5 opacity-60" title={reason}>
                        <div className="mb-4 flex items-start justify-between">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted"><Icon className="h-5 w-5 text-muted-foreground" /></div>
                          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">غير متاح</span>
                        </div>
                        <h3 className="mb-1 text-sm font-bold text-muted-foreground">{sector.label}</h3>
                        <p className="text-xs leading-relaxed text-muted-foreground/80">{reason}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
