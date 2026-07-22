import { useState } from 'react';
import { Truck, Shield, MapPin, Package, Cpu, BarChart3, X } from 'lucide-react';

interface FeatureDrawer {
  id: string;
  title: string;
  icon: any;
  color: string;
  content: React.ReactNode;
}

const features: FeatureDrawer[] = [
  {
    id: 'fleet', title: 'إدارة الأسطول والنقل', icon: Truck, color: '#0052FF',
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
            <p className="text-2xl font-black text-purple-600">97%</p>
            <p className="text-xs text-gray-600">نسبة التسليم</p>
          </div>
        </div>
        <div className="p-4 bg-gray-50 rounded-xl">
          <p className="text-sm font-bold mb-2">آخر الرحلات</p>
          <div className="space-y-2">
            <div className="flex justify-between text-xs"><span>الرياض → جدة</span><span className="text-green-600 font-bold">مكتمل</span></div>
            <div className="flex justify-between text-xs"><span>الدمام → الرياض</span><span className="text-blue-600 font-bold">في الطريق</span></div>
            <div className="flex justify-between text-xs"><span>السلي → المدينة</span><span className="text-orange-600 font-bold">قيد التحميل</span></div>
          </div>
        </div>
      </div>
    )
  },
  {
    id: 'compliance', title: 'امتثال سعودي كامل', icon: Shield, color: '#059669',
    content: (
      <div className="space-y-4">
        <div className="p-4 bg-green-50 rounded-xl border border-green-200">
          <p className="text-sm font-bold text-green-800 mb-2">الأنظمة المطبقة</p>
          <ul className="space-y-2 text-xs text-green-700">
            <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-200 rounded-full flex items-center justify-center text-[10px]">✓</span>نظام حماية البيانات الشخصية PDPL</li>
            <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-200 rounded-full flex items-center justify-center text-[10px]">✓</span>هيئة الزكاة والضريبة ZATCA</li>
            <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-200 rounded-full flex items-center justify-center text-[10px]">✓</span>هيئة النقل العام TGA</li>
            <li className="flex items-center gap-2"><span className="w-5 h-5 bg-green-200 rounded-full flex items-center justify-center text-[10px]">✓</span>تشفير AES-256 محلي</li>
          </ul>
        </div>
        <div className="p-4 bg-blue-50 rounded-xl border border-blue-100">
          <p className="text-sm font-bold text-blue-800 mb-1">تأمين البضائع</p>
          <p className="text-2xl font-black text-[#0052FF]">1,000,000 ر.س</p>
          <p className="text-xs text-blue-600">سقف التغطية — وثيقة مسؤولية الناقل المفتوحة</p>
        </div>
      </div>
    )
  },
  {
    id: 'map', title: 'خريطة حية', icon: MapPin, color: '#D97706',
    content: (
      <div className="space-y-4">
        <div className="h-48 bg-gray-100 rounded-xl flex items-center justify-center border border-gray-200">
          <div className="text-center">
            <MapPin size={40} className="mx-auto text-[#D97706] mb-2" />
            <p className="text-sm font-bold text-gray-700">خريطة التتبع الحي</p>
            <p className="text-xs text-gray-500">GPS + Geofencing</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="p-3 bg-green-50 rounded-lg text-center"><p className="text-lg font-black text-green-600">12</p><p className="text-[10px] text-gray-600">في الطريق</p></div>
          <div className="p-3 bg-blue-50 rounded-lg text-center"><p className="text-lg font-black text-blue-600">6</p><p className="text-[10px] text-gray-600">في الموقع</p></div>
          <div className="p-3 bg-gray-50 rounded-lg text-center"><p className="text-lg font-black text-gray-600">6</p><p className="text-[10px] text-gray-600">متوقف</p></div>
        </div>
      </div>
    )
  },
  {
    id: 'inventory', title: 'مخزون وباركود', icon: Package, color: '#7C3AED',
    content: (
      <div className="space-y-4">
        <div className="p-4 bg-purple-50 rounded-xl border border-purple-100">
          <p className="text-sm font-bold text-purple-800 mb-2">ماسح الباركود الذكي</p>
          <div className="h-24 bg-white rounded-lg border-2 border-dashed border-purple-200 flex items-center justify-center">
            <p className="text-xs text-purple-400">وجّه الكاميرا نحو الباركود</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 bg-purple-50 rounded-lg"><p className="text-lg font-black text-purple-600">1,247</p><p className="text-[10px] text-gray-600">صنف مسجل</p></div>
          <div className="p-3 bg-red-50 rounded-lg"><p className="text-lg font-black text-red-600">23</p><p className="text-[10px] text-gray-600">تحت الحد الأدنى</p></div>
        </div>
      </div>
    )
  },
  {
    id: 'iot', title: 'IoT وحساسات', icon: Cpu, color: '#0891B2',
    content: (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="p-4 bg-cyan-50 rounded-xl border border-cyan-100">
            <p className="text-xs text-gray-600">درجة الحرارة</p>
            <p className="text-2xl font-black text-cyan-600">4.2°C</p>
            <p className="text-[10px] text-green-600">ضمن النطاق</p>
          </div>
          <div className="p-4 bg-cyan-50 rounded-xl border border-cyan-100">
            <p className="text-xs text-gray-600">الرطوبة</p>
            <p className="text-2xl font-black text-cyan-600">62%</p>
            <p className="text-[10px] text-green-600">طبيعي</p>
          </div>
        </div>
        <div className="p-4 bg-gray-50 rounded-xl">
          <p className="text-sm font-bold mb-2">الحساسات النشطة</p>
          <div className="space-y-1">
            <div className="flex justify-between text-xs"><span>حساس حرارة — ثلاجة 1</span><span className="text-green-600">●</span></div>
            <div className="flex justify-between text-xs"><span>حساس GPS — شاحنة 7</span><span className="text-green-600">●</span></div>
            <div className="flex justify-between text-xs"><span>حساس وزن — رصيف 3</span><span className="text-orange-600">●</span></div>
          </div>
        </div>
      </div>
    )
  },
  {
    id: 'analytics', title: 'تحليلات ذكية', icon: BarChart3, color: '#DC2626',
    content: (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="p-4 bg-red-50 rounded-xl border border-red-100">
            <p className="text-xs text-gray-600">إيرادات الشهر</p>
            <p className="text-xl font-black text-red-600">847K</p>
            <p className="text-[10px] text-green-600">+12% عن الشهر السابق</p>
          </div>
          <div className="p-4 bg-blue-50 rounded-xl border border-blue-100">
            <p className="text-xs text-gray-600">عدد الشحنات</p>
            <p className="text-xl font-black text-blue-600">342</p>
            <p className="text-[10px] text-green-600">+8% نمو</p>
          </div>
        </div>
        <div className="p-4 bg-gray-50 rounded-xl">
          <p className="text-sm font-bold mb-2">أداء الأسبوع</p>
          <div className="flex items-end gap-1 h-16">
            {[40, 65, 45, 80, 55, 90, 70].map((h, i) => (
              <div key={i} className="flex-1 bg-[#0052FF] rounded-t" style={{ height: `${h}%`, opacity: 0.3 + (h / 100) * 0.7 }}></div>
            ))}
          </div>
          <div className="flex justify-between text-[9px] text-gray-400 mt-1">
            <span>سبت</span><span>أحد</span><span>اثنين</span><span>ثلاثاء</span><span>أربعاء</span><span>خميس</span><span>جمعة</span>
          </div>
        </div>
      </div>
    )
  },
];

export default function LandingPage({ onEnter }: { onEnter: () => void }) {
  const [activeDrawer, setActiveDrawer] = useState<string | null>(null);
  const activeFeature = features.find(f => f.id === activeDrawer);

  return (
    <div className="min-h-screen bg-white" dir="rtl">
      {/* Hero Section */}
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-[#0A1628] via-[#0A1628] to-[#0052FF]"></div>
        <div className="relative max-w-6xl mx-auto px-4 pt-12 pb-20">
          {/* Header */}
          <div className="flex items-center justify-between mb-12">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shadow-lg">
                <span className="text-white text-lg font-black">H</span>
              </div>
              <div>
                <h1 className="text-lg font-black text-white">منصة HRB</h1>
                <p className="text-[10px] text-white/60">V6.1 — برق غيث اللوجستية</p>
              </div>
            </div>
            <button
              onClick={onEnter}
              className="px-5 py-2.5 bg-white text-[#0052FF] text-sm font-bold rounded-xl hover:bg-white/90 transition-all shadow-lg active:scale-95"
            >
              دخول المنصة
            </button>
          </div>

          {/* Hero Content */}
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl md:text-4xl font-black text-white leading-tight mb-4">
              أدر عملياتك اللوجستية<br />
              <span className="text-[#60A5FA]">من مكان واحد</span>
            </h2>
            <p className="text-white/70 text-sm md:text-base leading-relaxed">
              منصة متكاملة لإدارة الأسطول والشحنات والمخزون — ممتثلة لأنظمة المملكة ومؤمّنة بسقف مليون ريال
            </p>
          </div>

          {/* Insurance Badge */}
          <div className="flex justify-center mb-10">
            <div className="inline-flex items-center gap-2 px-5 py-2.5 bg-white/10 border border-white/20 rounded-full backdrop-blur-sm">
              <Shield size={16} className="text-emerald-400" />
              <span className="text-sm font-bold text-white">تأمين بضائع: 1,000,000 ر.س — نشط</span>
            </div>
          </div>
        </div>
      </div>

      {/* Feature Cards */}
      <div className="max-w-6xl mx-auto px-4 pb-16">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {features.map((feature) => (
            <button
              key={feature.id}
              onClick={() => setActiveDrawer(feature.id)}
              className="p-5 bg-white border-2 border-gray-100 rounded-2xl text-right hover:border-[#0052FF]/30 hover:shadow-lg hover:shadow-blue-50 transition-all group active:scale-[0.97]"
            >
              <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-3 transition-colors" style={{ background: feature.color + '12' }}>
                <feature.icon size={22} style={{ color: feature.color }} />
              </div>
              <p className="text-sm font-bold text-gray-900 group-hover:text-[#0052FF] transition-colors">{feature.title}</p>
              <p className="text-[11px] text-gray-500 mt-1">اضغط للمعاينة الحية</p>
            </button>
          ))}
        </div>
      </div>

      {/* Sectors */}
      <div className="max-w-6xl mx-auto px-4 pb-16">
        <h3 className="text-lg font-black text-gray-900 mb-4">القطاعات المدعومة</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {[
            { label: 'إدارة الدعم اللوجستي والنقل', icon: '🚛' },
            { label: 'إدارة المتاجر والسوبرماركت وقطع الغيار', icon: '🏪' },
            { label: 'إدارة الورش والصيانة والمحروقات', icon: '🔧' },
            { label: 'إدارة المصانع والإنتاج', icon: '🏭' },
            { label: 'إدارة المزارع والمحاصيل', icon: '🌾' },
          ].map((sector, i) => (
            <div key={i} className="flex items-center gap-3 p-4 bg-gray-50 rounded-xl border border-gray-100">
              <span className="text-2xl">{sector.icon}</span>
              <span className="text-sm font-semibold text-gray-800">{sector.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div className="max-w-6xl mx-auto px-4 pb-16 text-center bg-gradient-to-b from-white to-blue-50 pt-8 rounded-3xl">
        <button
          onClick={onEnter}
          className="px-8 py-4 bg-[#0A1628] text-white font-bold text-base rounded-2xl hover:bg-[#0052FF] transition-all shadow-xl shadow-blue-200 active:scale-95"
        >
          ابدأ الآن — سجّل منشأتك
        </button>
        <p className="text-xs text-gray-400 mt-3">مجاني للتجربة • لا يتطلب بطاقة ائتمان</p>
      </div>

      {/* Feature Drawer */}
      {activeDrawer && activeFeature && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center">
          <div className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setActiveDrawer(null)}></div>
          <div className="relative bg-white rounded-t-3xl md:rounded-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: activeFeature.color + '15' }}>
                  <activeFeature.icon size={20} style={{ color: activeFeature.color }} />
                </div>
                <h3 className="text-base font-black text-gray-900">{activeFeature.title}</h3>
              </div>
              <button onClick={() => setActiveDrawer(null)} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors">
                <X size={16} className="text-gray-600" />
              </button>
            </div>
            {activeFeature.content}
            <button
              onClick={() => { setActiveDrawer(null); onEnter(); }}
              className="w-full mt-5 py-3 bg-[#0052FF] text-white font-bold rounded-xl text-sm hover:bg-[#003ECB] transition-all active:scale-[0.97]"
            >
              فهمت — أريد التسجيل
            </button>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="bg-[#0A1628] py-6 text-center">
        <p className="text-xs text-white/50">منصة HRB V6.1 • شركة برق غيث اللوجستية • حي السلي، الرياض</p>
      </footer>
    </div>
  );
}
