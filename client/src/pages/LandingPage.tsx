import { useState, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import { Zap, Package, Truck, Users, BarChart3, Shield, ChevronLeft, X, ChevronRight, ChevronDown, Globe } from "lucide-react";
import { trpc } from "@/lib/trpc";

const PROMO_SLIDES = [
  { title: "منصة HRB Engine", subtitle: "الحل اللوجستي الذكي لشركة برق غيث", desc: "إدارة متكاملة للشحنات والمركبات والعملاء بتقنية متطورة وبيانات حية", color: "from-blue-600 to-blue-800" },
  { title: "تتبع الشحنات لحظياً", subtitle: "مراقبة كاملة لكل شحنة", desc: "تتبع مباشر لحالة الشحنات من الاستلام حتى التسليم مع إشعارات فورية", color: "from-purple-600 to-purple-800" },
  { title: "إدارة الأسطول", subtitle: "50 مركبة تحت إشرافك", desc: "مراقبة حالة المركبات والصيانة وتعيين السائقين بكل سهولة", color: "from-green-600 to-green-800" },
  { title: "التقارير والتحليلات", subtitle: "قرارات مبنية على البيانات", desc: "لوحات بيانات تفاعلية وتقارير مالية شاملة لتحسين الأداء", color: "from-amber-600 to-amber-800" },
  { title: "الامتثال والحوكمة", subtitle: "متوافق مع أنظمة PDPL", desc: "حماية البيانات وفق معايير هيئة الاتصالات وتقنية المعلومات السعودية", color: "from-red-600 to-red-800" },
  { title: "التكاملات الذكية", subtitle: "ربط مع الأنظمة الحكومية", desc: "تكامل مع ZATCA وهيئة النقل ونظام نفاذ للتحقق الإلكتروني", color: "from-teal-600 to-teal-800" },
];

function PromoModal({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", handler); document.body.style.overflow = ""; };
  }, [onClose]);

  const slide = PROMO_SLIDES[current];

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div className="relative w-full max-w-2xl bg-card border border-border rounded-2xl overflow-hidden shadow-2xl" onClick={e => e.stopPropagation()}>
        {/* Close */}
        <button onClick={onClose} className="absolute top-4 left-4 z-10 w-10 h-10 rounded-full bg-black/40 flex items-center justify-center text-white hover:bg-black/60 transition-colors">
          <X size={20} strokeWidth={2.5} />
        </button>
        {/* Slide */}
        <div className={`bg-gradient-to-br ${slide.color} p-10 text-white text-center`}>
          <div className="w-16 h-16 rounded-2xl bg-white/20 flex items-center justify-center mx-auto mb-4">
            <Zap size={32} className="text-white" />
          </div>
          <h2 className="text-2xl font-bold mb-2">{slide.title}</h2>
          <p className="text-white/80 font-medium mb-3">{slide.subtitle}</p>
          <p className="text-white/70 text-sm leading-relaxed">{slide.desc}</p>
        </div>
        {/* Controls */}
        <div className="p-5 flex items-center justify-between bg-card">
          <button onClick={() => setCurrent(c => (c - 1 + PROMO_SLIDES.length) % PROMO_SLIDES.length)} className="p-2 rounded-lg hover:bg-secondary transition-colors text-muted-foreground">
            <ChevronRight size={20} />
          </button>
          <div className="flex gap-2">
            {PROMO_SLIDES.map((_, i) => (
              <button key={i} onClick={() => setCurrent(i)} className={`w-2 h-2 rounded-full transition-all ${i === current ? 'bg-primary w-6' : 'bg-border'}`} />
            ))}
          </div>
          <button onClick={() => setCurrent(c => (c + 1) % PROMO_SLIDES.length)} className="p-2 rounded-lg hover:bg-secondary transition-colors text-muted-foreground">
            <ChevronLeft size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}

function PromoTicker() {
  const { data } = trpc.dashboard.stats.useQuery(undefined, { refetchInterval: 30000 });
  const s = data?.shipmentStats as any;
  const v = data?.vehicleStats as any;
  const items = [
    "🚀 منصة HRB Engine — برق غيث اللوجستية",
    `📦 ${s?.total || 150} شحنة مسجلة — ${s?.inTransit || 12} قيد التنفيذ الآن`,
    `🚛 ${v?.active || 35} مركبة نشطة من أصل ${v?.total || 50}`,
    "🔒 متوافق مع PDPL — حماية البيانات السعودية",
    "⚡ تكامل مع ZATCA وهيئة النقل",
    "📍 مقر السلي — الرياض، المملكة العربية السعودية",
  ];
  return (
    <div className="bg-primary/10 border-b border-primary/20 py-2 overflow-hidden">
      <div className="flex gap-12 animate-[ticker_30s_linear_infinite] whitespace-nowrap">
        {[...items, ...items].map((item, i) => (
          <span key={i} className="text-xs text-primary/80 font-medium shrink-0">{item}</span>
        ))}
      </div>
    </div>
  );
}

export default function LandingPage() {
  const [showPromo, setShowPromo] = useState(false);
  const [, navigate] = useLocation();

  const features = [
    { icon: Package, title: "إدارة الشحنات", desc: "تتبع 150+ شحنة بحالات حية", color: "text-blue-400" },
    { icon: Truck, title: "أسطول المركبات", desc: "50 مركبة مع بيانات السائقين", color: "text-green-400" },
    { icon: Users, title: "إدارة العملاء", desc: "50 عميل مع تاريخ الطلبات", color: "text-purple-400" },
    { icon: BarChart3, title: "التقارير الذكية", desc: "إحصائيات حية من قاعدة البيانات", color: "text-amber-400" },
    { icon: Shield, title: "الأمن والامتثال", desc: "PDPL + AES-256 + عزل المستأجرين", color: "text-red-400" },
    { icon: Globe, title: "التكاملات", desc: "ZATCA، GPS، WhatsApp، OpenAI", color: "text-teal-400" },
  ];

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {showPromo && <PromoModal onClose={() => setShowPromo(false)} />}
      <PromoTicker />

      {/* Nav */}
      <nav className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="container flex items-center justify-between h-16">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl hrb-gradient flex items-center justify-center">
              <Zap size={18} className="text-white" />
            </div>
            <div>
              <p className="font-bold text-sm text-foreground leading-tight">HRB Engine</p>
              <p className="text-xs text-muted-foreground">برق غيث اللوجستية</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => setShowPromo(true)} className="text-sm text-muted-foreground hover:text-foreground transition-colors">عن المنصة</button>
            <button onClick={() => navigate("/dashboard")} className="px-4 py-2 rounded-lg hrb-gradient text-white text-sm font-medium hover:opacity-90 transition-opacity">
              دخول المنصة
            </button>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="flex-1 flex items-center justify-center py-20 px-4">
        <div className="text-center max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-medium mb-6">
            <Zap size={12} />
            منصة لوجستية ذكية — حي السلي، الرياض
          </div>
          <h1 className="text-4xl md:text-5xl font-bold text-foreground mb-4 leading-tight">
            منصة <span className="text-primary">HRB Engine</span>
            <br />لإدارة الأعمال اللوجستية
          </h1>
          <p className="text-muted-foreground text-lg mb-8 leading-relaxed">
            نظام متكامل لإدارة الشحنات والمركبات والعملاء لشركة برق غيث اللوجستية،
            مع بيانات حية وتكاملات ذكية وامتثال كامل للأنظمة السعودية.
          </p>
          <div className="flex items-center justify-center gap-4 flex-wrap">
            <button onClick={() => navigate("/dashboard")} className="px-6 py-3 rounded-xl hrb-gradient text-white font-semibold hover:opacity-90 transition-opacity flex items-center gap-2">
              دخول لوحة التحكم
              <ChevronLeft size={18} />
            </button>
            <button onClick={() => setShowPromo(true)} className="px-6 py-3 rounded-xl border border-border text-foreground font-semibold hover:bg-secondary transition-colors">
              استعراض المزايا
            </button>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-16 px-4 border-t border-border">
        <div className="container">
          <h2 className="text-2xl font-bold text-foreground text-center mb-10">مزايا المنصة</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {features.map((f) => (
              <div key={f.title} className="hrb-card p-5 hover:border-primary/30 transition-colors">
                <f.icon size={24} className={`${f.color} mb-3`} />
                <h3 className="font-semibold text-foreground mb-1">{f.title}</h3>
                <p className="text-sm text-muted-foreground">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border py-6 px-4 text-center text-sm text-muted-foreground">
        <p>© 2026 HRB Engine — برق غيث اللوجستية — حي السلي، الرياض</p>
      </footer>
    </div>
  );
}

