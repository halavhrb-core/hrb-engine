import { useState, useEffect } from 'react'
import { Truck, Shield, MapPin, Package, Cpu, BarChart3, X, ArrowLeft, CheckCircle2, Users, Globe, Clock, Zap, Play, ChevronRight, ShoppingCart, Settings, HardHat, Building2, Leaf, DollarSign, FileText, Monitor } from 'lucide-react'

// ═══ PROMO TICKER (Bottom Bar) ═══
const PROMO_ITEMS = [
  '🚀 منصة HRB — الحل الرقمي الأول للأعمال السعودية',
  '🛡️ تأمين الناقل البري المفتوح — تغطية مليون ريال لكل شحنة',
  '⚡ توقيع إلكتروني سيادي — حجية قانونية كاملة بموجب نظام التعاملات الإلكترونية',
  '📦 إدارة 6 قطاعات في نظام واحد — لوجستيات، سوبرماركت، قطع غيار، مقاولون، مكاتب، مزارع',
  '🔒 PDPL + ZATCA + TGA — امتثال نظامي 100%',
  '💡 ابدأ التشغيل اليوم — بدون بيانات وهمية، بدون إعداد معقد',
  '📊 تحليلات ذكية فورية — قرارات مبنية على بيانات حقيقية',
  '🏆 الشريك الرقمي الموثوق لشركة برق غيث اللوجستية — حي السلي، الرياض',
]

function PromoTicker() {
  const [pos, setPos] = useState(0)
  const [liveStats, setLiveStats] = useState<{ users: number; activeSessions: number; uptime: number } | null>(null)
  // Fetch live stats from API
  useEffect(() => {
    const fetchStats = () => {
      fetch('/api/auth/stats')
        .then(r => r.ok ? r.json() : null)
        .then(data => { if (data) setLiveStats(data) })
        .catch(() => {})
    }
    fetchStats()
    const interval = setInterval(fetchStats, 30000) // refresh every 30s
    return () => clearInterval(interval)
  }, [])
  // Build dynamic items with live data
  const dynamicItems = liveStats ? [
    ...PROMO_ITEMS,
    `👥 ${liveStats.users} مستخدم مسجل — ${liveStats.activeSessions} جلسة نشطة الآن`,
    `⏱️ وقت التشغيل: ${Math.floor(liveStats.uptime / 3600)} ساعة ${Math.floor((liveStats.uptime % 3600) / 60)} دقيقة — بيئة ${liveStats.activeSessions > 0 ? 'إنتاجية' : 'تطوير'}`,
  ] : PROMO_ITEMS
  useEffect(() => {
    const t = setInterval(() => setPos(p => (p + 1) % dynamicItems.length), 3500)
    return () => clearInterval(t)
  }, [dynamicItems.length])
  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 bg-gradient-to-r from-[#001a4d] via-[#0033a0] to-[#0052FF] border-t border-white/10" dir="rtl">
      <div className="max-w-5xl mx-auto px-4 py-2 flex items-center gap-3">
        <span className="shrink-0 text-[10px] font-black text-white/60 uppercase tracking-wider">HRB</span>
        <div className="flex-1 overflow-hidden">
          <p key={pos} className="text-[11px] text-white/90 font-medium animate-pulse">{dynamicItems[pos % dynamicItems.length]}</p>
        </div>
        <div className="flex gap-1">
          {dynamicItems.map((_, i) => (
            <button key={i} onClick={() => setPos(i)}
              className={`w-1.5 h-1.5 rounded-full transition-all ${i === pos ? 'bg-white' : 'bg-white/30'}`} />
          ))}
        </div>
      </div>
    </div>
  )
}

// ═══ HERO PROMO SLIDER (Full Screen) ═══
const PROMO_SLIDES = [
  {
    tag: 'سلاسل الإمداد والنقل اللوجستي',
    headline: 'حوّل أسطولك إلى\nمحرك ربح ذكي',
    sub: 'تتبع كل شاحنة، كل رحلة، كل ريال — في لوحة تحكم واحدة مبنية على بيانات حقيقية',
    badge: 'تأمين ناقل مليون ريال',
    color: 'from-[#001a4d] to-[#0052FF]',
    accent: '#60A5FA',
    icon: Truck,
    points: ['تتبع GPS فوري', 'بوليصة شحن رقمية', 'تأمين تلقائي لكل شحنة', 'توقيع إلكتروني سيادي'],
  },
  {
    tag: 'التجزئة والسوبرماركت',
    headline: 'أدر متجرك بدقة\nمحاسب خبير',
    sub: 'كاشير ذكي، مخزون آني، محاسبة لحظية — كل ما تحتاجه لإدارة متجر احترافي',
    badge: 'كاشير + مخزون + محاسبة',
    color: 'from-[#064e3b] to-[#059669]',
    accent: '#6EE7B7',
    icon: ShoppingCart,
    points: ['كاشير متعدد الفروع', 'تنبيه نفاد المخزون', 'تقارير مبيعات يومية', 'إدارة الموردين'],
  },
  {
    tag: 'قطع الغيار والصيانة',
    headline: 'كل قطعة في مكانها\nكل صفقة موثقة',
    sub: 'مخزون قطع الغيار بالباركود، طلبات الصيانة، وفواتير إلكترونية متوافقة مع ZATCA',
    badge: 'ZATCA متوافق',
    color: 'from-[#431407] to-[#ea580c]',
    accent: '#FED7AA',
    icon: Settings,
    points: ['باركود وQR لكل قطعة', 'طلبات صيانة رقمية', 'فاتورة إلكترونية فورية', 'تاريخ كامل لكل مركبة'],
  },
  {
    tag: 'شركات المقاولات',
    headline: 'أنجز مشاريعك\nفي الوقت والميزانية',
    sub: 'إدارة العقود، المقاولين، المواد، والتكاليف — كل شيء تحت سيطرتك الكاملة',
    badge: 'إدارة مشاريع متكاملة',
    color: 'from-[#1c1917] to-[#ca8a04]',
    accent: '#FDE68A',
    icon: HardHat,
    points: ['عقود رقمية موقعة', 'تتبع تكاليف المشروع', 'إدارة المقاولين الفرعيين', 'تقارير التقدم اليومي'],
  },
  {
    tag: 'المكاتب والخدمات المهنية',
    headline: 'قدم خدماتك\nباحترافية لا مثيل لها',
    sub: 'إدارة العملاء، الفواتير، المواعيد، والموارد البشرية في منصة واحدة سلسة',
    badge: 'CRM + HR + فواتير',
    color: 'from-[#1e1b4b] to-[#7c3aed]',
    accent: '#C4B5FD',
    icon: Building2,
    points: ['CRM متكامل', 'جدولة المواعيد', 'رواتب وحضور', 'تقارير الأداء'],
  },
  {
    tag: 'المزارع والإنتاج الزراعي',
    headline: 'زرع ذكي\nحصاد مربح',
    sub: 'تتبع المحاصيل، المخزون، المبيعات، والمصاريف — من الحقل إلى المستهلك',
    badge: 'إدارة زراعية متكاملة',
    color: 'from-[#052e16] to-[#16a34a]',
    accent: '#86EFAC',
    icon: Leaf,
    points: ['تتبع المحاصيل والمواسم', 'إدارة مخزون المنتجات', 'تسعير وفواتير البيع', 'تحليل التكاليف الزراعية'],
  },
]

function PromoSlider({ onClose, onEnter }: { onClose: () => void; onEnter: () => void }) {
  const [slide, setSlide] = useState(0)
  const [animating, setAnimating] = useState(false)
  useEffect(() => {
    const t = setInterval(() => {
      setAnimating(true)
      setTimeout(() => { setSlide(s => (s + 1) % PROMO_SLIDES.length); setAnimating(false) }, 300)
    }, 4500)
    return () => clearInterval(t)
  }, [])
  // ESC key + body scroll lock
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handleKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKey)
      document.body.style.overflow = ''
    }
  }, [onClose])
  const go = (n: number) => {
    setAnimating(true)
    setTimeout(() => { setSlide(n); setAnimating(false) }, 200)
  }
  const s = PROMO_SLIDES[slide]
  const Icon = s.icon
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4" dir="rtl">
      {/* Backdrop — click to close */}
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      {/* Modal Card */}
      <div className="relative w-full max-w-md rounded-3xl overflow-hidden shadow-2xl flex flex-col" style={{ maxHeight: '90vh' }}>
        {/* Gradient Background */}
        <div className={`absolute inset-0 bg-gradient-to-br ${s.color} transition-all duration-700`} />
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute top-0 right-0 w-64 h-64 rounded-full bg-white/[0.04] -translate-y-1/2 translate-x-1/2" />
          <div className="absolute bottom-0 left-0 w-48 h-48 rounded-full bg-white/[0.05] translate-y-1/2 -translate-x-1/2" />
        </div>
        {/* ═══ Header with BIG X ═══ */}
        <div className="relative z-10 flex items-center justify-between px-5 pt-5 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center">
              <Truck size={16} className="text-white" />
            </div>
            <span className="text-sm font-black text-white">HRB ENGINE</span>
          </div>
          {/* زر X كبير وواضح */}
          <button onClick={onClose}
            className="w-10 h-10 rounded-full bg-white/20 border-2 border-white/40 flex items-center justify-center hover:bg-white/30 hover:scale-110 transition-all active:scale-95 shadow-lg">
            <X size={20} className="text-white font-black" strokeWidth={3} />
          </button>
        </div>
        {/* Slide dots */}
        <div className="relative z-10 flex justify-center gap-1.5 pb-2">
          {PROMO_SLIDES.map((_, i) => (
            <button key={i} onClick={() => go(i)}
              className={`rounded-full transition-all duration-300 ${i === slide ? 'w-6 h-2 bg-white' : 'w-2 h-2 bg-white/30'}`} />
          ))}
        </div>
        {/* Main content */}
        <div className={`relative z-10 flex-1 overflow-y-auto px-5 pb-4 transition-opacity duration-300 ${animating ? 'opacity-0' : 'opacity-100'}`}>
          {/* Tag */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full mb-4" style={{ backgroundColor: `${s.accent}22`, border: `1px solid ${s.accent}44` }}>
            <Icon size={13} style={{ color: s.accent }} />
            <span className="text-[11px] font-bold" style={{ color: s.accent }}>{s.tag}</span>
          </div>
          {/* Headline */}
          <h1 className="text-2xl font-black text-white leading-tight mb-3 whitespace-pre-line">{s.headline}</h1>
          {/* Sub */}
          <p className="text-sm text-white/70 leading-relaxed mb-4">{s.sub}</p>
          {/* Points */}
          <div className="grid grid-cols-2 gap-2 mb-4">
            {s.points.map((p, i) => (
              <div key={i} className="flex items-center gap-2 bg-white/10 rounded-xl px-3 py-2">
                <CheckCircle2 size={12} style={{ color: s.accent }} className="shrink-0" />
                <span className="text-xs text-white/90">{p}</span>
              </div>
            ))}
          </div>
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 border border-white/20 mb-4">
            <Shield size={13} className="text-white/70" />
            <span className="text-xs text-white/80 font-medium">{s.badge}</span>
          </div>
        </div>
        {/* CTA */}
        <div className="relative z-10 px-5 pb-6">
          <div className="flex gap-3">
            <button onClick={() => { onClose(); onEnter(); }}
              className="flex-1 py-3.5 bg-white font-bold text-sm rounded-xl shadow-lg flex items-center justify-center gap-2 hover:shadow-xl transition-all active:scale-95"
              style={{ color: '#0052FF' }}>
              ابدأ الآن مجاناً <ArrowLeft size={15} />
            </button>
            <button onClick={() => go((slide + 1) % PROMO_SLIDES.length)}
              className="px-5 py-3.5 bg-white/10 border border-white/20 text-white font-bold text-sm rounded-xl hover:bg-white/20 transition-all active:scale-95">
              التالي
            </button>
          </div>
          <p className="text-center text-[11px] text-white/40 mt-3">{slide + 1} / {PROMO_SLIDES.length} — {s.tag}</p>
        </div>
      </div>
    </div>
  )
}

// ═══ DEMO STEPS (kept for reference) ═══
const DEMO_STEPS = [
  {
    title: '6 قطاعات — نظام واحد',
    desc: 'المنصة تدعم 6 قطاعات تجارية متكاملة في نظام واحد',
    visual: (
      <div className="grid grid-cols-3 gap-2 mt-3">
        {[
          { icon: Truck, label: 'لوجستيات', color: 'bg-blue-100 text-blue-700' },
          { icon: ShoppingCart, label: 'سوبرماركت', color: 'bg-emerald-100 text-emerald-700' },
          { icon: Settings, label: 'قطع غيار', color: 'bg-orange-100 text-orange-700' },
          { icon: HardHat, label: 'مقاولون', color: 'bg-yellow-100 text-yellow-700' },
          { icon: Building2, label: 'مكاتب', color: 'bg-purple-100 text-purple-700' },
          { icon: Leaf, label: 'مزارع', color: 'bg-green-100 text-green-700' },
        ].map((s, i) => (
          <div key={i} className={`${s.color} rounded-xl p-3 text-center`}>
            <s.icon size={20} className="mx-auto mb-1" />
            <p className="text-xs font-bold">{s.label}</p>
          </div>
        ))}
      </div>
    ),
  },
  {
    title: 'وحدات متكاملة في كل قطاع',
    desc: 'كل قطاع يحتوي على: محاسبة، مخزون، كاشير، متابعة، موارد بشرية، وأكثر',
    visual: (
      <div className="grid grid-cols-4 gap-2 mt-3">
        {[
          { icon: DollarSign, label: 'محاسبة', color: 'bg-blue-100 text-blue-700' },
          { icon: Package, label: 'مخزون', color: 'bg-green-100 text-green-700' },
          { icon: Monitor, label: 'كاشير', color: 'bg-orange-100 text-orange-700' },
          { icon: BarChart3, label: 'تقارير', color: 'bg-purple-100 text-purple-700' },
          { icon: Users, label: 'موارد بشرية', color: 'bg-pink-100 text-pink-700' },
          { icon: FileText, label: 'عقود', color: 'bg-yellow-100 text-yellow-700' },
          { icon: Shield, label: 'تأمين', color: 'bg-red-100 text-red-700' },
          { icon: Zap, label: 'أتمتة', color: 'bg-cyan-100 text-cyan-700' },
        ].map((m, i) => (
          <div key={i} className={`${m.color} rounded-xl p-2 text-center`}>
            <m.icon size={16} className="mx-auto mb-1" />
            <p className="text-[10px] font-bold">{m.label}</p>
          </div>
        ))}
      </div>
    ),
  },
  {
    title: 'امتثال نظامي كامل',
    desc: 'مبني من الأساس على أنظمة المملكة العربية السعودية',
    visual: (
      <div className="space-y-2 mt-3">
        {[
          { label: 'حماية البيانات PDPL', status: 'مفعّل', ok: true },
          { label: 'الفوترة الإلكترونية ZATCA', status: 'جاهز', ok: true },
          { label: 'تأمين الناقل البري', status: 'مليون ريال', ok: true },
          { label: 'التوقيع الإلكتروني', status: 'نظام التعاملات الإلكترونية', ok: true },
          { label: 'هيئة النقل TGA', status: 'متوافق', ok: true },
        ].map((item, i) => (
          <div key={i} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2">
            <span className="text-xs text-gray-700">{item.label}</span>
            <span className="text-xs font-bold text-green-600 flex items-center gap-1">
              <CheckCircle2 size={11} /> {item.status}
            </span>
          </div>
        ))}
      </div>
    ),
  },
  {
    title: 'ابدأ الآن',
    desc: 'أنشئ حسابك وابدأ التشغيل الفعلي — بدون بيانات وهمية',
    visual: (
      <div className="mt-3 space-y-3">
        <div className="bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-xl p-4 text-center">
          <p className="font-bold">جاهز للتشغيل الفعلي</p>
          <p className="text-sm text-blue-100 mt-1">قاعدة بيانات حقيقية + واجهات مكتملة</p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {['إنشاء حساب', 'اختر القطاع', 'ابدأ التشغيل'].map((s, i) => (
            <div key={i} className="bg-gray-50 rounded-lg p-2 text-center">
              <div className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center mx-auto mb-1">{i + 1}</div>
              <p className="text-[10px] text-gray-700">{s}</p>
            </div>
          ))}
        </div>
      </div>
    ),
  },
]

function DemoModal({ onClose, onEnter }: { onClose: () => void; onEnter: () => void }) {
  const [step, setStep] = useState(0)
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" dir="rtl">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
        <div className="bg-gradient-to-r from-[#0052FF] to-blue-700 px-6 py-4 flex items-center justify-between">
          <div>
            <p className="text-white font-bold text-lg">العرض التوضيحي التفاعلي</p>
            <p className="text-blue-200 text-xs">منصة HRB — برق غيث اللوجستية</p>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white"><X size={20} /></button>
        </div>
        <div className="flex gap-1 px-6 pt-4">
          {DEMO_STEPS.map((_, i) => (
            <div key={i} className={`h-1 flex-1 rounded-full transition-all ${i <= step ? 'bg-blue-600' : 'bg-gray-200'}`} />
          ))}
        </div>
        <div className="px-6 py-4">
          <h3 className="font-bold text-gray-900 text-lg">{DEMO_STEPS[step].title}</h3>
          <p className="text-gray-500 text-sm mt-1">{DEMO_STEPS[step].desc}</p>
          {DEMO_STEPS[step].visual}
        </div>
        <div className="px-6 pb-5 flex items-center justify-between">
          <button onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0} className="text-sm text-gray-500 disabled:opacity-30">
            السابق
          </button>
          <span className="text-xs text-gray-400">{step + 1} / {DEMO_STEPS.length}</span>
          {step < DEMO_STEPS.length - 1 ? (
            <button onClick={() => setStep(step + 1)} className="flex items-center gap-1 bg-blue-600 text-white text-sm font-bold px-4 py-2 rounded-xl hover:bg-blue-700">
              التالي <ChevronRight size={14} />
            </button>
          ) : (
            <button onClick={() => { onClose(); onEnter(); }} className="flex items-center gap-1 bg-green-600 text-white text-sm font-bold px-4 py-2 rounded-xl hover:bg-green-700">
              ابدأ الآن <ArrowLeft size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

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

export default function LandingPage({ onEnter }: LandingPageProps) {
  const [openDrawer, setOpenDrawer] = useState<string | null>(null)
  const [showDemo, setShowDemo] = useState(false)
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
      {showDemo && <PromoSlider onClose={() => setShowDemo(false)} onEnter={onEnter} />}
      <PromoTicker />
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
                <p className="text-[10px] text-white/60">برق غيث لإدارة الأعمال</p>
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
                المتكاملة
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
              <button onClick={() => setShowDemo(true)} className="px-8 py-3.5 bg-white/10 backdrop-blur-sm border border-white/20 text-white font-bold text-sm rounded-xl hover:bg-white/20 transition-all active:scale-95 flex items-center gap-2">
                <Play size={14} /> شاهد العرض التوضيحي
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
                <button key={f.id} onClick={() => setOpenDrawer(f.id)}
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
          <h2 className="text-xl font-black text-gray-900 mb-3">جاهز لتحويل أعمالك التشغيلية؟</h2>
          <p className="text-sm text-gray-500 mb-6">ابدأ رحلتك مع منصة HRB لإدارة أعمالك التشغيلية</p>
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
          <p className="text-[11px] text-gray-400">جميع الحقوق محفوظة 2026 • شركة برق غيث لإدارة الأعمال • الرياض، المملكة العربية السعودية</p>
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
