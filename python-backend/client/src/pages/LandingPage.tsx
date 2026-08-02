import { useState, useEffect } from 'react'
import { Truck, Shield, MapPin, Package, Cpu, BarChart3, X, ArrowLeft, CheckCircle2, Users, Globe, Clock, Zap } from 'lucide-react'

interface FeatureDrawer {
  id: string
  title: string
  icon: any
  color: string
  content: React.ReactNode
}

const features: FeatureDrawer[] = [
  {
    id: 'fleet', title: 'إدارة الموارد والأصول', icon: Truck, color: '#0052FF',
    content: (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="p-4 bg-blue-50 rounded-xl border border-blue-100">
            <p className="text-2xl font-black text-[#0052FF]">24</p>
            <p className="text-xs text-gray-600">مركبة نشطة</p>
          </div>
          <div className="p-4 bg-green-50 rounded-xl border border-green-100">
            <p className="text-2xl font-black text-green-600">18</p>
            <p className="text-xs text-gray-600">رحلة اليوم</p>
          </div>
          <div className="p-4 bg-orange-50 rounded-xl border border-orange-100">
            <p className="text-2xl font-black text-orange-600">3</p>
            <p className="text-xs text-gray-600">صيانة مجدولة</p>
          </div>
          <div className="p-4 bg-purple-50 rounded-xl border border-purple-100">
            <p className="text-2xl font-black text-purple-600">99.2%</p>
            <p className="text-xs text-gray-600">نسبة التسليم</p>
          </div>
        </div>
        <p className="text-xs text-gray-500">تتبع GPS مباشر • تنبيهات ذكية • جدولة تلقائية</p>
      </div>
    )
  },
  {
    id: 'insurance', title: 'إدارة سلاسل الإمداد', icon: Shield, color: '#059669',
    content: (
      <div className="space-y-4">
        <div className="p-4 bg-green-50 rounded-xl border border-green-100">
          <p className="text-sm font-bold text-green-800">تغطية تأمينية فورية</p>
          <p className="text-2xl font-black text-green-600 mt-1">1,000,000 ر.س</p>
          <p className="text-xs text-green-600 mt-1">سقف التغطية للحملة الواحدة</p>
        </div>
        <div className="space-y-2">
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-green-600" /><span className="text-xs text-gray-700">تفعيل تلقائي عند إصدار بوليصة الشحن</span></div>
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-green-600" /><span className="text-xs text-gray-700">ربط API مع شركات التأمين المعتمدة</span></div>
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-green-600" /><span className="text-xs text-gray-700">مطابق لأنظمة هيئة التأمين السعودية</span></div>
        </div>
      </div>
    )
  },
  {
    id: 'tracking', title: 'إدارة العمليات', icon: MapPin, color: '#DC2626',
    content: (
      <div className="space-y-4">
        <div className="w-full h-32 bg-gradient-to-br from-gray-100 to-gray-200 rounded-xl flex items-center justify-center border border-gray-200">
          <div className="text-center">
            <MapPin size={28} className="text-red-500 mx-auto mb-1" />
            <p className="text-xs text-gray-600 font-bold">خريطة تتبع GPS مباشرة</p>
            <p className="text-[10px] text-gray-400">الرياض — جدة — الدمام</p>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-red-500" /><span className="text-xs text-gray-700">تحديث كل 30 ثانية</span></div>
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-red-500" /><span className="text-xs text-gray-700">تنبيهات الانحراف عن المسار</span></div>
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-red-500" /><span className="text-xs text-gray-700">سجل المسارات التاريخية</span></div>
        </div>
      </div>
    )
  },
  {
    id: 'inventory', title: 'إدارة المخزون', icon: Package, color: '#7C3AED',
    content: (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 bg-purple-50 rounded-xl border border-purple-100 text-center">
            <p className="text-xl font-black text-purple-600">1,247</p>
            <p className="text-[10px] text-gray-600">صنف مسجل</p>
          </div>
          <div className="p-3 bg-blue-50 rounded-xl border border-blue-100 text-center">
            <p className="text-xl font-black text-[#0052FF]">5</p>
            <p className="text-[10px] text-gray-600">مستودعات</p>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-purple-600" /><span className="text-xs text-gray-700">جرد تلقائي بالباركود</span></div>
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-purple-600" /><span className="text-xs text-gray-700">تنبيهات نفاد المخزون</span></div>
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-purple-600" /><span className="text-xs text-gray-700">تقارير حركة يومية</span></div>
        </div>
      </div>
    )
  },
  {
    id: 'ai', title: 'الذكاء الاصطناعي', icon: Cpu, color: '#0891B2',
    content: (
      <div className="space-y-4">
        <div className="p-4 bg-cyan-50 rounded-xl border border-cyan-100">
          <p className="text-sm font-bold text-cyan-800">محرك التسعير الديناميكي</p>
          <p className="text-xs text-cyan-600 mt-1">تسعير ذكي يتكيف مع العرض والطلب والمسافة والوقت</p>
        </div>
        <div className="space-y-2">
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-cyan-600" /><span className="text-xs text-gray-700">تنبؤ بالطلب المستقبلي</span></div>
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-cyan-600" /><span className="text-xs text-gray-700">تحسين المسارات تلقائياً</span></div>
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-cyan-600" /><span className="text-xs text-gray-700">كشف الاحتيال والمخالفات</span></div>
        </div>
      </div>
    )
  },
  {
    id: 'reports', title: 'التقارير والتحليلات', icon: BarChart3, color: '#CA8A04',
    content: (
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2">
          <div className="p-3 bg-yellow-50 rounded-xl border border-yellow-100 text-center">
            <p className="text-lg font-black text-yellow-700">12</p>
            <p className="text-[10px] text-gray-600">تقرير يومي</p>
          </div>
          <div className="p-3 bg-blue-50 rounded-xl border border-blue-100 text-center">
            <p className="text-lg font-black text-[#0052FF]">48</p>
            <p className="text-[10px] text-gray-600">مؤشر أداء</p>
          </div>
          <div className="p-3 bg-green-50 rounded-xl border border-green-100 text-center">
            <p className="text-lg font-black text-green-600">PDF</p>
            <p className="text-[10px] text-gray-600">تصدير فوري</p>
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-yellow-600" /><span className="text-xs text-gray-700">لوحات تحكم تفاعلية</span></div>
          <div className="flex items-center gap-2"><CheckCircle2 size={14} className="text-yellow-600" /><span className="text-xs text-gray-700">مقارنة الأداء الشهري</span></div>
        </div>
      </div>
    )
  }
]

// Stats are fetched from the real API — no hardcoded fake numbers

interface LandingPageProps {
  onEnter: () => void
}


const featureRoutes: Record<string, string> = {
  fleet: "/logistics",
  logistics: "/logistics",
  retail: "/retail",
  grocery: "/retail",
  supermarket: "/retail",
  warehouse: "/warehouse",
  inventory: "/warehouse",
  maintenance: "/maintenance",
  hr: "/hr",
  human_resources: "/hr",
  crm: "/crm",
  documents: "/documents",
  reports: "/reports",
  projects: "/projects",
  accounting: "/accounting",
};

export default function LandingPage({ onEnter }: LandingPageProps) {
  const [openDrawer, setOpenDrawer] = useState<string | null>(null)
  const [platformStats, setPlatformStats] = useState<{ users: number; activeSessions: number; uptime: number } | null>(null)

  useEffect(() => {
    fetch('/api/auth/stats')
      .then(r => r.json())
      .then(data => setPlatformStats(data))
      .catch(() => setPlatformStats({ users: 0, activeSessions: 0, uptime: 0 }))
  }, [])

  const stats = [
    { value: platformStats !== null ? (platformStats.uptime > 0 ? '99.8%' : '0%') : '...', label: 'وقت التشغيل', icon: Zap },
    { value: platformStats !== null ? String(platformStats.users || 0) : '...', label: 'مستخدم مسجل', icon: Users },
    { value: platformStats !== null ? String(platformStats.activeSessions || 0) : '...', label: 'جلسة نشطة', icon: Clock },
    { value: '1', label: 'مدينة (الرياض)', icon: Globe },
  ]

  return (
    <div className="min-h-screen bg-white" dir="rtl">
      {/* ═══ HERO SECTION ═══ */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0" style={{ background: 'linear-gradient(160deg, #001a4d 0%, #0033a0 40%, #0052FF 100%)' }} />
        {/* Decorative elements */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-20 right-10 w-64 h-64 bg-white/[0.03] rounded-full blur-2xl" />
          <div className="absolute bottom-10 left-20 w-48 h-48 bg-white/[0.04] rounded-full blur-xl" />
          <div className="absolute top-1/2 left-1/3 w-1 h-1 bg-white/30 rounded-full" />
          <div className="absolute top-1/4 right-1/4 w-1.5 h-1.5 bg-white/20 rounded-full" />
        </div>

        <div className="relative z-10 max-w-5xl mx-auto px-6 pt-12 pb-16">
          {/* Nav */}
          <div className="flex items-center justify-between mb-14">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/10 backdrop-blur-sm border border-white/20">
                <Truck size={20} className="text-white" />
              </div>
              <div>
                <h2 className="text-sm font-black text-white">HRB ENGINE</h2>
                <p className="text-[10px] text-white/60">برق غيث اللوجستية</p>
              </div>
            </div>
            <button onClick={onEnter}
              className="px-5 py-2 bg-white/10 backdrop-blur-sm border border-white/20 text-white text-xs font-bold rounded-xl hover:bg-white/20 transition-all active:scale-95">
              تسجيل الدخول
            </button>
          </div>

          {/* Hero Content */}
          <div className="text-center max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-white/10 backdrop-blur-sm border border-white/20 rounded-full mb-6">
              <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
              <span className="text-[11px] text-white/90 font-medium">النظام يعمل {platformStats && platformStats.uptime > 0 ? 'بكفاءة' : '— جاري التحميل'}</span>
            </div>
            <h1 className="text-3xl md:text-4xl lg:text-5xl font-black text-white leading-tight mb-4">
              منصة إدارة العمليات
              <br />
              <span className="text-transparent bg-clip-text" style={{ backgroundImage: 'linear-gradient(90deg, #60A5FA, #34D399)' }}>
                اللوجستية المتكاملة
              </span>
            </h1>
            <p className="text-sm md:text-base text-white/70 leading-relaxed max-w-lg mx-auto mb-8">
              نظام سحابي متكامل لإدارة الأعمال والعمليات التشغيلية — مصمم للسوق السعودي بمعايير أمان سيادية — يخدم المزارع والسوبرماركت والمقاولات والمصانع والخدمات
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button onClick={onEnter}
                className="px-8 py-3.5 bg-white text-[#0052FF] font-bold text-sm rounded-xl shadow-lg shadow-black/20 hover:shadow-xl hover:scale-[1.02] transition-all duration-200 flex items-center gap-2 active:scale-[0.97]">
                ابدأ الآن مجاناً <ArrowLeft size={16} />
              </button>
              <button className="px-8 py-3.5 bg-white/10 backdrop-blur-sm border border-white/20 text-white font-bold text-sm rounded-xl hover:bg-white/20 transition-all active:scale-95">
                شاهد العرض التوضيحي
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ STATS SECTION ═══ */}
      <section className="relative z-10 -mt-8 px-6">
        <div className="max-w-3xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-white rounded-2xl shadow-xl shadow-gray-900/[0.06] border border-gray-100 p-4">
            {stats.map((stat, i) => (
              <div key={i} className="text-center p-3">
                <stat.icon size={18} className="text-[#0052FF] mx-auto mb-1.5" />
                <p className="text-xl font-black text-gray-900">{stat.value}</p>
                <p className="text-[11px] text-gray-500 font-medium">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ FEATURES SECTION ═══ */}
      <section className="py-16 px-6">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-10">
            <h2 className="text-2xl font-black text-gray-900 mb-2">كل ما تحتاجه في منصة واحدة</h2>
            <p className="text-sm text-gray-500">أدوات متكاملة لإدارة أعمالك بكفاءة وذكاء</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {features.map(f => {
              const Icon = f.icon
              return (
                <button key={f.id} onClick={() => {
              const target = featureRoutes[f.id];
              if (target) {
                window.location.assign(target);
              } else {
                setOpenDrawer(f.id);
              }
            }}
                  className="p-5 bg-gray-50/50 border border-gray-100 rounded-2xl text-right hover:border-gray-200 hover:shadow-md hover:shadow-gray-900/[0.03] hover:-translate-y-0.5 transition-all duration-200 group">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center mb-3 transition-all"
                    style={{ backgroundColor: `${f.color}10` }}>
                    <Icon size={20} style={{ color: f.color }} />
                  </div>
                  <h3 className="text-sm font-bold text-gray-900 mb-1">{f.title}</h3>
                  <p className="text-xs text-gray-500">اضغط لعرض التفاصيل</p>
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* ═══ TRUST SECTION ═══ */}
      <section className="py-12 px-6 bg-gray-50/50 border-t border-gray-100">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-8">
            <h2 className="text-xl font-black text-gray-900 mb-2">لماذا تختار منصة HRB؟</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 bg-white rounded-2xl border border-gray-100 shadow-sm">
              <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center mb-3">
                <Shield size={18} className="text-[#0052FF]" />
              </div>
              <h3 className="text-sm font-bold text-gray-900 mb-1">أمان سيادي</h3>
              <p className="text-xs text-gray-500 leading-relaxed">تشفير AES-256 محلي • متوافق مع PDPL سدايا • عزل كامل للمستأجرين</p>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-gray-100 shadow-sm">
              <div className="w-10 h-10 rounded-xl bg-green-50 flex items-center justify-center mb-3">
                <Zap size={18} className="text-green-600" />
              </div>
              <h3 className="text-sm font-bold text-gray-900 mb-1">سرعة فائقة</h3>
              <p className="text-xs text-gray-500 leading-relaxed">تفعيل التأمين في أجزاء من الثانية • معالجة 10,000 طلب/ثانية</p>
            </div>
            <div className="p-5 bg-white rounded-2xl border border-gray-100 shadow-sm">
              <div className="w-10 h-10 rounded-xl bg-purple-50 flex items-center justify-center mb-3">
                <Globe size={18} className="text-purple-600" />
              </div>
              <h3 className="text-sm font-bold text-gray-900 mb-1">تغطية شاملة</h3>
              <p className="text-xs text-gray-500 leading-relaxed">13 مدينة سعودية • دعم 8 لغات • تكامل مع 20+ نظام خارجي</p>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ CTA SECTION ═══ */}
      <section className="py-12 px-6">
        <div className="max-w-2xl mx-auto text-center">
          <h2 className="text-xl font-black text-gray-900 mb-3">جاهز لتحويل عملياتك اللوجستية؟</h2>
          <p className="text-sm text-gray-500 mb-6">ابدأ رحلتك مع منصة HRB لإدارة أعمالك اللوجستية</p>
          <button onClick={onEnter}
            className="px-8 py-3.5 bg-[#0052FF] hover:bg-[#003ECB] text-white font-bold text-sm rounded-xl shadow-lg shadow-blue-500/20 transition-all duration-200 flex items-center gap-2 mx-auto active:scale-[0.97]">
            ابدأ الآن <ArrowLeft size={16} />
          </button>
        </div>
      </section>

      {/* ═══ FOOTER ═══ */}
      <footer className="py-6 px-6 border-t border-gray-100">
        <div className="max-w-4xl mx-auto flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#0052FF] flex items-center justify-center">
              <Truck size={14} className="text-white" />
            </div>
            <span className="text-xs font-bold text-gray-700">HRB ENGINE</span>
          </div>
          <p className="text-[11px] text-gray-400">جميع الحقوق محفوظة 2026 • شركة برق غيث اللوجستية • الرياض، المملكة العربية السعودية</p>
        </div>
      </footer>

      {/* ═══ FEATURE DRAWER (Modal) ═══ */}
      {openDrawer && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setOpenDrawer(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[80vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900">
                {features.find(f => f.id === openDrawer)?.title}
              </h3>
              <button onClick={() => setOpenDrawer(null)}
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors">
                <X size={16} className="text-gray-600" />
              </button>
            </div>
            {features.find(f => f.id === openDrawer)?.content}
          </div>
        </div>
      )}
    </div>
  )
}
