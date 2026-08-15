import { useLocation } from "wouter";
import { Truck, ShoppingCart, Wrench, BarChart3, Factory, Users, Zap, ChevronLeft } from "lucide-react";

const SECTORS = [
  {
    id: "logistics", label: "اللوجستيات والنقل",
    desc: ["الرحلات", "الشحنات", "الأسطول", "التتبع المباشر", "السائقون", "طلبات النقل", "المصروفات"],
    icon: Truck, bg: "bg-blue-600", path: "/sectors/logistics",
  },
  {
    id: "retail", label: "السوبرماركت والتجزئة",
    desc: ["نقطة بيع (كاشير)", "إدارة المخزون", "الباركود والأصناف", "العروض والخصومات", "التقارير اليومية", "ولاء العملاء"],
    icon: ShoppingCart, bg: "bg-green-600", path: "/sectors/retail",
  },
  {
    id: "inventory", label: "المستودعات والمخزون",
    desc: ["أوامر الشراء", "حركات المخزون", "قطع الغيار", "الجرد", "المحاسبة", "الراكد", "العملاء", "الفواتير", "الإعدادات", "التقارير"],
    icon: Wrench, bg: "bg-orange-600", path: "/sectors/inventory",
  },
  {
    id: "hr", label: "الموارد البشرية",
    desc: ["الموظفون", "الحضور", "الرواتب", "الإجازات", "التوظيف", "التقييم"],
    icon: Users, bg: "bg-purple-600", path: "/sectors/hr",
  },
  {
    id: "accounting", label: "المحاسبة والمالية",
    desc: ["دفتر الأستاذ", "القيود اليومية", "ZATCA", "الميزانية", "التقارير المالية", "مراكز التكلفة"],
    icon: BarChart3, bg: "bg-amber-600", path: "/sectors/accounting",
  },
  {
    id: "projects", label: "المشاريع والمقاولات",
    desc: ["جداول الكميات BOQ", "الجدول الزمني", "المطالبات", "الجودة والسلامة"],
    icon: Factory, bg: "bg-rose-600", path: "/sectors/projects",
  },
];

const BOTTOM_NAV = [
  { emoji: "🏠", label: "الرئيسية", path: "/" },
  { emoji: "📦", label: "المخزون", path: "/sectors/inventory" },
  { emoji: "🚛", label: "اللوجستيات", path: "/sectors/logistics" },
  { emoji: "🔧", label: "الصيانة", path: "/sectors/maintenance" },
  { emoji: "🛒", label: "التجزئة", path: "/sectors/retail" },
  { emoji: "⚡", label: "المزيد", path: "/hub" },
];

function LiveTicker() {
  const items = [
    "🔐 دخول آمن إلى منصة HRB",
    "📍 الرياض — المملكة العربية السعودية",
  ];
  return (
    <div className="bg-blue-50 border-b border-blue-100 py-1.5 overflow-hidden">
      <div className="flex gap-10 animate-[ticker_20s_linear_infinite] whitespace-nowrap px-4">
        {[...items, ...items].map((item, i) => (
          <span key={i} className="text-xs text-blue-700 font-medium shrink-0">{item}</span>
        ))}
      </div>
    </div>
  );
}

/**
 * App renders this with onEnter and owns the showLanding state, but the page navigated
 * through its own router hook without telling the parent, so showLanding stayed true and
 * the landing page could reappear over a route the user had already reached. The callback
 * is invoked alongside every navigation away from here.
 */
type LandingPageProps = {
  onEnter?: () => void;
};

export default function LandingPage({ onEnter }: LandingPageProps) {
  const [, navigateTo] = useLocation();
  const navigate = (path: string) => {
    onEnter?.();
    navigateTo(path);
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col" dir="rtl">
      <header className="bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between sticky top-0 z-50 shadow-sm">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center shadow-md">
            <Zap size={18} className="text-white" />
          </div>
          <div>
            <div className="font-bold text-gray-900 text-sm leading-tight">منصة HRB</div>
            <div className="text-xs text-gray-500">برق غيث اللوجستية</div>
          </div>
        </div>
        <button
          onClick={() => navigate("/login")}
          className="bg-gray-900 text-white text-sm px-4 py-2 rounded-xl font-medium transition-transform active:scale-95"
        >
          دخول المنصة
        </button>
      </header>

      <LiveTicker />

      <div className="px-4 pt-5 pb-3">
        <h1 className="text-2xl font-bold text-gray-900 leading-tight mb-1.5">
          منصة واحدة لكل القطاعات
        </h1>
        <p className="text-gray-500 text-sm leading-relaxed">
          نظام تشغيلي متكامل مصمم للسوق السعودي — محاسبة، مخزون، كاشير، متابعة، وأكثر
        </p>
      </div>

      <div className="flex-1 px-4 pb-24 space-y-3">
        {SECTORS.map((sector) => {
          const Icon = sector.icon;
          return (
            <div
              key={sector.id}
              onClick={() => navigate(sector.path)}
              className={`${sector.bg} rounded-2xl p-4 cursor-pointer transition-transform active:scale-[0.98] shadow-md`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center">
                    <Icon size={20} className="text-white" />
                  </div>
                  <span className="text-white font-bold text-base">{sector.label}</span>
                </div>
                <button className="bg-white text-gray-900 text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1 shrink-0">
                  ابدأ الآن
                  <ChevronLeft size={12} />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sector.desc.map((item, i) => (
                  <span key={i} className="bg-white/20 text-white text-xs px-2 py-0.5 rounded-full">
                    ✓ {item}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 flex items-center justify-around px-1 py-2 z-50 shadow-lg">
        {BOTTOM_NAV.map((item) => (
          <button
            key={item.path}
            onClick={() => navigate(item.path)}
            className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl hover:bg-gray-100 transition-colors min-w-0 flex-1"
          >
            <span className="text-xl leading-none">{item.emoji}</span>
            <span className="text-[10px] text-gray-600 truncate w-full text-center">{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
