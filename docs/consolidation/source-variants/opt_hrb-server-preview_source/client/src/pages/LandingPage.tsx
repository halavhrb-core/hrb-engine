import { useState, useEffect, useRef } from 'react'
import { Truck, ShoppingCart, Wrench, HardHat, Briefcase, Sprout, ArrowLeft, ChevronDown, Shield, Zap, Lock, BarChart3, Package, Users, Globe, CheckCircle2 } from 'lucide-react'

interface Props {
  onEnter: () => void
}

const sectors = [
  {
    id: 'logistics',
    title: 'اللوجستيات والنقل',
    subtitle: 'إدارة الأساطيل والشحنات والرحلات',
    icon: Truck,
    gradient: 'from-blue-600 to-blue-800',
    accent: 'blue',
    features: ['إدارة الأسطول', 'تتبع مباشر GPS', 'بوالص الشحن', 'جدولة الرحلات', 'إدارة السائقين', 'التأمين التلقائي'],
  },
  {
    id: 'supermarket',
    title: 'السوبرماركت والتجزئة',
    subtitle: 'نقاط البيع والمخزون والعملاء',
    icon: ShoppingCart,
    gradient: 'from-green-600 to-green-800',
    accent: 'green',
    features: ['نقطة بيع (كاشير)', 'إدارة المخزون', 'الباركود والأصناف', 'العروض والخصومات', 'ولاء العملاء', 'التقارير اليومية'],
  },
  {
    id: 'spareparts',
    title: 'قطع الغيار',
    subtitle: 'المستودعات والتوريد والصيانة',
    icon: Wrench,
    gradient: 'from-orange-600 to-orange-800',
    accent: 'orange',
    features: ['كتالوج القطع', 'إدارة المستودعات', 'طلبات التوريد', 'التوافق والبدائل', 'تسعير ديناميكي', 'ربط الموردين'],
  },
  {
    id: 'contractors',
    title: 'المقاولون',
    subtitle: 'المشاريع والعقود والمستخلصات',
    icon: HardHat,
    gradient: 'from-purple-600 to-purple-800',
    accent: 'purple',
    features: ['إدارة المشاريع', 'جداول الكميات BOQ', 'المستخلصات', 'مراقبة التقدم', 'السلامة والجودة', 'إدارة المقاولين الباطن'],
  },
  {
    id: 'offices',
    title: 'المكاتب الخدمية',
    subtitle: 'العقود والمعاملات والأرشفة',
    icon: Briefcase,
    gradient: 'from-slate-600 to-slate-800',
    accent: 'slate',
    features: ['إدارة العقود', 'المعاملات الحكومية', 'الأرشفة الإلكترونية', 'المواعيد والمهام', 'الفوترة الإلكترونية', 'إدارة الموظفين'],
  },
  {
    id: 'farms',
    title: 'المزارع',
    subtitle: 'الإنتاج والمحاصيل والتوزيع',
    icon: Sprout,
    gradient: 'from-emerald-600 to-emerald-800',
    accent: 'emerald',
    features: ['إدارة المحاصيل', 'جدولة الري', 'تتبع الإنتاج', 'إدارة العمالة', 'التوزيع والبيع', 'مراقبة المناخ'],
  },
]

export default function LandingPage({ onEnter }: Props) {
  const [activeSlide, setActiveSlide] = useState(0)
  const [isAutoPlay, setIsAutoPlay] = useState(true)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (isAutoPlay) {
      intervalRef.current = setInterval(() => {
        setActiveSlide(prev => (prev + 1) % sectors.length)
      }, 3500)
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current) }
  }, [isAutoPlay])

  const handleSlideClick = (index: number) => {
    setActiveSlide(index)
    setIsAutoPlay(false)
    setTimeout(() => setIsAutoPlay(true), 10000)
  }

  const currentSector = sectors[activeSlide]
  const Icon = currentSector.icon

  return (
    <div className="min-h-screen bg-white overflow-x-hidden" dir="rtl">
      {/* Header */}
      <header className="fixed top-0 w-full z-50 bg-white/90 backdrop-blur-md border-b border-gray-100">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-blue-800 flex items-center justify-center">
              <Truck className="w-5 h-5 text-white" />
            </div>
            <span className="font-black text-lg text-gray-900">منصة HRB</span>
          </div>
          <button
            onClick={onEnter}
            className="px-5 py-2 bg-gray-900 text-white text-sm font-bold rounded-xl hover:bg-gray-800 transition-colors"
          >
            دخول المنصة
          </button>
        </div>
      </header>

      {/* Hero Section with 6 Dynamic Slides */}
      <section className="pt-24 pb-16 px-4">
        <div className="max-w-7xl mx-auto">
          {/* Title */}
          <div className="text-center mb-12">
            <h1 className="text-4xl md:text-5xl font-black text-gray-900 mb-4">
              منصة واحدة لكل القطاعات
            </h1>
            <p className="text-lg text-gray-500 max-w-2xl mx-auto">
              نظام تشغيلي متكامل مصمم للسوق السعودي — محاسبة، مخزون، كاشير، متابعة، وأكثر
            </p>
          </div>

          {/* Main Slide Display */}
          <div className={`relative rounded-3xl bg-gradient-to-br ${currentSector.gradient} p-8 md:p-12 text-white shadow-2xl transition-all duration-700 min-h-[320px]`}>
            <div className="absolute top-0 left-0 w-full h-full opacity-10 rounded-3xl overflow-hidden">
              <div className="absolute top-10 left-20 w-40 h-40 bg-white rounded-full blur-3xl" />
              <div className="absolute bottom-10 right-10 w-32 h-32 bg-white rounded-full blur-2xl" />
            </div>
            <div className="relative flex flex-col md:flex-row items-start md:items-center gap-8">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center border border-white/20">
                    <Icon className="w-7 h-7" />
                  </div>
                  <div>
                    <h2 className="text-2xl md:text-3xl font-black">{currentSector.title}</h2>
                    <p className="text-white/70 text-sm">{currentSector.subtitle}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2 mt-6">
                  {currentSector.features.map((f, i) => (
                    <div key={i} className="flex items-center gap-2 bg-white/10 rounded-xl px-3 py-2 border border-white/10">
                      <CheckCircle2 size={14} className="text-white/70 flex-shrink-0" />
                      <span className="text-xs font-medium">{f}</span>
                    </div>
                  ))}
                </div>
              </div>
              <button
                onClick={onEnter}
                className="flex items-center gap-2 px-6 py-3 bg-white text-gray-900 font-bold rounded-xl hover:bg-gray-100 transition-colors shadow-lg"
              >
                <span>ابدأ الآن</span>
                <ArrowLeft size={16} />
              </button>
            </div>
          </div>

          {/* Slide Indicators */}
          <div className="flex justify-center gap-2 mt-6">
            {sectors.map((sector, i) => {
              const SIcon = sector.icon
              return (
                <button
                  key={sector.id}
                  onClick={() => handleSlideClick(i)}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all duration-300 ${
                    i === activeSlide
                      ? 'bg-gray-900 text-white shadow-lg scale-105'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <SIcon size={14} />
                  <span className="hidden md:inline">{sector.title.split(' ')[0]}</span>
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* Marketing Sections */}
      <section className="py-20 px-4 bg-gray-50">
        <div className="max-w-6xl mx-auto space-y-20">
          {/* من نحن */}
          <div className="text-center">
            <span className="text-xs font-bold text-blue-600 bg-blue-50 px-3 py-1 rounded-full">الرؤية</span>
            <h2 className="text-3xl font-black text-gray-900 mt-4 mb-4">نُعيد تعريف إدارة الأعمال</h2>
            <p className="text-gray-500 max-w-3xl mx-auto leading-relaxed">
              منصة HRB ليست مجرد برنامج — إنها بنية تحتية رقمية سيادية مصممة من الصفر للسوق السعودي.
              نجمع بين الذكاء التشغيلي والامتثال التام لأنظمة المملكة في منظومة واحدة تخدم ستة قطاعات حيوية.
            </p>
          </div>

          {/* ماذا نقدم */}
          <div>
            <div className="text-center mb-10">
              <span className="text-xs font-bold text-green-600 bg-green-50 px-3 py-1 rounded-full">القدرات</span>
              <h2 className="text-3xl font-black text-gray-900 mt-4">كل ما يحتاجه عملك في مكان واحد</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { icon: BarChart3, title: 'محاسبة متكاملة', desc: 'دفتر أستاذ، قيود، ميزانية، فواتير إلكترونية ZATCA، مراكز تكلفة' },
                { icon: Package, title: 'مخزون ذكي', desc: 'تتبع لحظي، جرد، حركات، نقطة إعادة طلب، أصناف متعددة المستودعات' },
                { icon: ShoppingCart, title: 'نقطة بيع (كاشير)', desc: 'واجهة سريعة، باركود، طباعة فواتير، خصومات، نهاية يوم تلقائية' },
                { icon: Globe, title: 'تتبع ومراقبة', desc: 'GPS مباشر، كاميرات، حساسات حرارة ورطوبة، تنبيهات فورية' },
                { icon: Users, title: 'موارد بشرية', desc: 'حضور وانصراف، رواتب، إجازات، تقييم أداء، هيكل تنظيمي' },
                { icon: Shield, title: 'أمان سيادي', desc: 'تشفير AES-256، عزل مستأجرين، PDPL، استضافة محلية 100%' },
              ].map((item, i) => (
                <div key={i} className="bg-white rounded-2xl p-6 border border-gray-100 hover:shadow-lg hover:-translate-y-1 transition-all duration-300">
                  <div className="w-11 h-11 rounded-xl bg-gray-900 flex items-center justify-center mb-4">
                    <item.icon className="w-5 h-5 text-white" />
                  </div>
                  <h3 className="font-bold text-gray-900 mb-2">{item.title}</h3>
                  <p className="text-sm text-gray-500 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* ماذا تجد */}
          <div className="bg-white rounded-3xl p-8 md:p-12 border border-gray-100 shadow-sm">
            <div className="text-center mb-10">
              <span className="text-xs font-bold text-purple-600 bg-purple-50 px-3 py-1 rounded-full">التجربة</span>
              <h2 className="text-3xl font-black text-gray-900 mt-4">بيئة عمل لا تشبه أي شيء آخر</h2>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { num: '6', label: 'قطاعات مدعومة' },
                { num: '∞', label: 'فروع ومستودعات' },
                { num: '24/7', label: 'مراقبة مباشرة' },
                { num: '100%', label: 'امتثال سعودي' },
                { num: '<1s', label: 'زمن الاستجابة' },
                { num: '0', label: 'أوراق مطلوبة' },
                { num: 'AES-256', label: 'تشفير البيانات' },
                { num: 'API', label: 'تكامل مفتوح' },
              ].map((stat, i) => (
                <div key={i} className="text-center p-4 rounded-xl bg-gray-50">
                  <p className="text-2xl font-black text-gray-900">{stat.num}</p>
                  <p className="text-xs text-gray-500 mt-1">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>

          {/* ماذا ستكسب */}
          <div>
            <div className="text-center mb-10">
              <span className="text-xs font-bold text-orange-600 bg-orange-50 px-3 py-1 rounded-full">العائد</span>
              <h2 className="text-3xl font-black text-gray-900 mt-4">استثمارك يبدأ بالعائد من اليوم الأول</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { icon: Zap, title: 'توفير 70% من الوقت الإداري', desc: 'أتمتة كاملة للعمليات المتكررة — الفوترة، الجرد، التقارير، الرواتب' },
                { icon: Lock, title: 'حماية قانونية كاملة', desc: 'امتثال تام لأنظمة ZATCA وPDPL وهيئة النقل — بدون مخالفات أو غرامات' },
                { icon: BarChart3, title: 'قرارات مبنية على بيانات', desc: 'تقارير لحظية وتحليلات ذكية تكشف الفرص وتمنع الخسائر قبل وقوعها' },
                { icon: Globe, title: 'توسع بلا حدود', desc: 'أضف فروعاً ومستودعات وموظفين بدون تغيير النظام — مصمم للنمو' },
              ].map((item, i) => (
                <div key={i} className="flex gap-4 p-6 bg-white rounded-2xl border border-gray-100 hover:shadow-lg transition-all duration-300">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-gray-800 to-gray-900 flex items-center justify-center flex-shrink-0">
                    <item.icon className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-900 mb-1">{item.title}</h3>
                    <p className="text-sm text-gray-500 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 px-4 bg-gradient-to-br from-gray-900 to-black text-white">
        <div className="max-w-3xl mx-auto text-center">
          <h2 className="text-3xl font-black mb-4">جاهز لتحويل عملك؟</h2>
          <p className="text-gray-400 mb-8">ادخل المنصة الآن واستكشف كل القطاعات — بدون التزام</p>
          <button
            onClick={onEnter}
            className="inline-flex items-center gap-2 px-8 py-4 bg-white text-gray-900 font-bold rounded-xl hover:bg-gray-100 transition-colors text-lg shadow-xl"
          >
            <span>ادخل المنصة</span>
            <ArrowLeft size={20} />
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-8 px-4 bg-gray-950 text-center">
        <p className="text-xs text-gray-500">جميع الحقوق محفوظة 2026 • منصة HRB لإدارة الأعمال المتكاملة • الرياض، المملكة العربية السعودية</p>
      </footer>
    </div>
  )
}
