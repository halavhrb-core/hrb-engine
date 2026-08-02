import { useLocation } from "wouter";
import {
  Truck, Users, BarChart3, ShoppingCart, Package,
  Building2, Factory, Leaf, Camera, Zap, Settings,
  ChevronLeft, LayoutDashboard, Brain, FileText, Wrench
} from "lucide-react";

const SECTORS = [
  {
    id: "logistics",
    label: "اللوجستيات",
    desc: "إدارة الأسطول والشحنات والسائقين والرحلات",
    icon: Truck,
    color: "from-blue-600 to-blue-800",
    accent: "border-blue-500/30 hover:border-blue-500",
    path: "/sectors/logistics",
    badge: "نشط",
  },
  {
    id: "hr",
    label: "الموارد البشرية",
    desc: "الموظفون، الرواتب، الحضور، التوظيف",
    icon: Users,
    color: "from-purple-600 to-purple-800",
    accent: "border-purple-500/30 hover:border-purple-500",
    path: "/sectors/hr",
    badge: "نشط",
  },
  {
    id: "accounting",
    label: "المحاسبة والمالية",
    desc: "دفتر الأستاذ، القيود، ZATCA، الميزانية",
    icon: BarChart3,
    color: "from-amber-600 to-amber-800",
    accent: "border-amber-500/30 hover:border-amber-500",
    path: "/sectors/accounting",
    badge: "نشط",
  },
  {
    id: "retail",
    label: "التجزئة والسوبرماركت",
    desc: "نقاط البيع، المنتجات، الفواتير، العملاء",
    icon: ShoppingCart,
    color: "from-green-600 to-green-800",
    accent: "border-green-500/30 hover:border-green-500",
    path: "/sectors/retail",
    badge: "نشط",
  },
  {
    id: "inventory",
    label: "المستودعات والمخزون",
    desc: "إدارة المخزون، الحركات، قطع الغيار",
    icon: Package,
    color: "from-cyan-600 to-cyan-800",
    accent: "border-cyan-500/30 hover:border-cyan-500",
    path: "/sectors/inventory",
    badge: "نشط",
  },
  {
    id: "projects",
    label: "المشاريع والمقاولات",
    desc: "BOQ، الجداول الزمنية، المطالبات، الجودة",
    icon: Building2,
    color: "from-orange-600 to-orange-800",
    accent: "border-orange-500/30 hover:border-orange-500",
    path: "/sectors/projects",
    badge: "نشط",
  },
  {
    id: "crm",
    label: "إدارة العلاقات",
    desc: "العملاء، العروض، العقود، الشكاوى",
    icon: FileText,
    color: "from-rose-600 to-rose-800",
    accent: "border-rose-500/30 hover:border-rose-500",
    path: "/sectors/crm",
    badge: "نشط",
  },
  {
    id: "monitoring",
    label: "المراقبة والأمن",
    desc: "الكاميرات، الحساسات، مراقبة البضائع",
    icon: Camera,
    color: "from-slate-600 to-slate-800",
    accent: "border-slate-500/30 hover:border-slate-500",
    path: "/sectors/monitoring",
    badge: "نشط",
  },
  {
    id: "ai",
    label: "مركز الذكاء الاصطناعي",
    desc: "مساعدون متخصصون، Model Routing، تحليل البيانات",
    icon: Brain,
    color: "from-violet-600 to-violet-800",
    accent: "border-violet-500/30 hover:border-violet-500",
    path: "/sectors/ai",
    badge: "جديد",
  },
  {
    id: "integrations",
    label: "التكاملات",
    desc: "ZATCA، هيئة النقل، n8n، Microsoft، APIs",
    icon: Zap,
    color: "from-teal-600 to-teal-800",
    accent: "border-teal-500/30 hover:border-teal-500",
    path: "/sectors/integrations",
    badge: "نشط",
  },
  {
    id: "maintenance",
    label: "الصيانة والأصول",
    desc: "قطع الغيار، أوامر الصيانة، الأصول الثابتة",
    icon: Wrench,
    color: "from-yellow-600 to-yellow-800",
    accent: "border-yellow-500/30 hover:border-yellow-500",
    path: "/sectors/maintenance",
    badge: "نشط",
  },
  {
    id: "admin",
    label: "إدارة النظام",
    desc: "المستخدمون، الصلاحيات، الإعدادات، الأمن",
    icon: Settings,
    color: "from-gray-600 to-gray-800",
    accent: "border-gray-500/30 hover:border-gray-500",
    path: "/admin/readiness",
    badge: "إدارة",
  },
];

export default function SectorHub() {
  const [, navigate] = useLocation();

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-background/95 backdrop-blur border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center">
              <Zap className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-bold text-sm text-foreground leading-tight">HRB Engine</p>
              <p className="text-xs text-muted-foreground">Enterprise Business OS</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate("/dashboard")}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-sm font-medium transition-colors"
            >
              <LayoutDashboard size={16} />
              <span className="hidden sm:inline">مركز القيادة</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Title */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">اختر القطاع</h1>
          <p className="text-muted-foreground">
            كل قطاع نظام مستقل كامل — اختر القطاع للدخول إلى بيئة العمل الخاصة به
          </p>
        </div>

        {/* Quick Access: Dashboard */}
        <div
          onClick={() => navigate("/dashboard")}
          className="mb-6 p-5 rounded-2xl border border-primary/30 bg-primary/5 hover:bg-primary/10 cursor-pointer transition-all group"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shrink-0">
              <LayoutDashboard className="w-6 h-6 text-white" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-1">
                <h2 className="font-bold text-foreground">مركز القيادة</h2>
                <span className="text-xs bg-primary/20 text-primary px-2 py-0.5 rounded-full">الرئيسي</span>
              </div>
              <p className="text-sm text-muted-foreground">KPIs، مؤشرات الأداء، الإشعارات، المهام، الموافقات، حالة النظام</p>
            </div>
            <ChevronLeft className="w-5 h-5 text-muted-foreground group-hover:text-primary transition-colors" />
          </div>
        </div>

        {/* Sectors Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {SECTORS.map((sector) => {
            const Icon = sector.icon;
            return (
              <div
                key={sector.id}
                onClick={() => navigate(sector.path)}
                className={`group cursor-pointer rounded-2xl border bg-card p-5 transition-all duration-200 hover:shadow-lg hover:-translate-y-0.5 ${sector.accent}`}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${sector.color} flex items-center justify-center shrink-0`}>
                    <Icon className="w-5 h-5 text-white" />
                  </div>
                  <span className="text-xs bg-secondary text-muted-foreground px-2 py-0.5 rounded-full">
                    {sector.badge}
                  </span>
                </div>
                <h3 className="font-bold text-foreground mb-1 text-sm">{sector.label}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{sector.desc}</p>
                <div className="mt-4 flex items-center gap-1 text-xs text-muted-foreground group-hover:text-primary transition-colors">
                  <span>دخول القطاع</span>
                  <ChevronLeft size={12} />
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
