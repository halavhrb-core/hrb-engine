import { useState, useEffect } from 'react';

const API = '/api/v1/pricing';

interface Template {
  id: string;
  label: { ar: string; en: string };
  modules: string[];
  module_count: number;
}

const TEMPLATE_ICONS: Record<string, string> = {
  logistics: '🚛',
  manufacturing: '🏭',
  farms: '🌾',
  warehousing: '📦',
  retail: '🏪',
  automotive: '🔧',
  field_services: '👷',
  individuals: '👤',
  bakhour_dawsari: '🪔',
  bakhour_omani: '🪔',
  bakhour_emirati: '🪔',
  restaurants: '🍽️',
  grocery: '🛒',
  oud_perfumes: '🌸',
  mobile_stores: '📱',
  petroleum: '⛽',
};

const TEMPLATE_DESCRIPTIONS: Record<string, string> = {
  logistics: 'إدارة الشحنات والرحلات والأسطول والتتبع اللحظي وإثبات التسليم',
  manufacturing: 'خطوط الإنتاج وأوامر العمل والجودة والصيانة والمواد الخام',
  farms: 'إدارة المحاصيل والري والأسمدة والحصاد والتخزين البارد',
  warehousing: 'إدارة المخزون والمواقع والاستلام والتحويل والجرد',
  retail: 'نقاط البيع والفروع والمخزون والعروض والباركود',
  automotive: 'أوامر الصيانة وقطع الغيار والحجوزات والضمانات',
  field_services: 'إرسال الفرق الميدانية والمهام والتتبع الجغرافي',
  individuals: 'تسجيل مزدوج: منشأة تجارية أو فرد/أسرة منتجة/حراج',
  bakhour_dawsari: 'إنتاج وتعبئة البخور الدوسري مع تتبع المواد والجودة',
  bakhour_omani: 'إنتاج وتعبئة البخور العماني مع إدارة المخزون',
  bakhour_emirati: 'إنتاج وتعبئة البخور الإماراتي مع الفوترة الإلكترونية',
  restaurants: 'إدارة المطاعم والكافيهات والبوفيهات مع نقاط البيع',
  grocery: 'إدارة البقالات والسوبرماركت مع تتبع الصلاحية',
  oud_perfumes: 'إدارة العود والعطور والعبايات مع CRM متقدم',
  mobile_stores: 'محلات الجوالات والصيانة مع تتبع الأجهزة',
  petroleum: 'محطات الوقود وإدارة الديزل والبنزين مع IoT',
};

export default function IndustryTemplates() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [config, setConfig] = useState<any>(null);

  useEffect(() => {
    fetch(`${API}/templates`)
      .then(r => r.json())
      .then(d => setTemplates(d.templates || []))
      .catch(() => {});
  }, []);

  const loadConfig = async (templateId: string) => {
    try {
      const res = await fetch(`${API}/template-config/${templateId}`);
      const data = await res.json();
      setConfig(data);
    } catch {}
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0a1628] via-[#0d2137] to-[#0a1628] text-white p-4 md:p-8">
      <div className="text-center mb-8">
        <h1 className="text-3xl md:text-4xl font-bold bg-gradient-to-r from-[#0052FF] to-[#4da6ff] bg-clip-text text-transparent">
          القوالب القطاعية
        </h1>
        <p className="text-gray-400 mt-2">16 قالب جاهز للتفعيل الفوري — اختر قطاعك وابدأ العمل</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {templates.map(tmpl => (
          <button
            key={tmpl.id}
            onClick={() => { setSelectedTemplate(tmpl); loadConfig(tmpl.id); }}
            className={`p-5 rounded-2xl text-right transition-all border ${
              selectedTemplate?.id === tmpl.id
                ? 'bg-[#0052FF]/20 border-[#0052FF] shadow-lg shadow-blue-500/20'
                : 'bg-white/5 border-white/10 hover:border-[#0052FF]/50 hover:bg-white/10'
            }`}
          >
            <div className="text-3xl mb-2">{TEMPLATE_ICONS[tmpl.id] || '📋'}</div>
            <h3 className="font-bold text-lg">{tmpl.label?.ar || tmpl.id}</h3>
            <p className="text-xs text-gray-400 mt-1 line-clamp-2">{TEMPLATE_DESCRIPTIONS[tmpl.id] || ''}</p>
            <div className="mt-3 flex items-center gap-2">
              <span className="px-2 py-0.5 bg-[#0052FF]/20 text-[#4da6ff] text-xs rounded-lg">
                {tmpl.module_count} وحدة
              </span>
            </div>
          </button>
        ))}
      </div>

      {/* Template Detail Modal */}
      {selectedTemplate && config && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-[#0d2137] border border-white/10 rounded-2xl p-6 max-w-lg w-full max-h-[80vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <button onClick={() => { setSelectedTemplate(null); setConfig(null); }}
                className="text-gray-400 hover:text-white text-2xl">✕</button>
              <h3 className="text-xl font-bold text-[#4da6ff]">
                {TEMPLATE_ICONS[selectedTemplate.id]} {selectedTemplate.label?.ar}
              </h3>
            </div>

            <p className="text-gray-400 mb-4">{TEMPLATE_DESCRIPTIONS[selectedTemplate.id]}</p>

            <h4 className="font-bold text-[#4da6ff] mb-2">الوحدات المضمنة:</h4>
            <div className="space-y-2 mb-4">
              {config.module_details?.map((m: any) => (
                <div key={m.id} className="flex justify-between items-center bg-white/5 rounded-lg p-2">
                  <span className="text-[#4da6ff] text-sm">{m.price_sar} ر.س</span>
                  <span className="text-sm">{m.id.replace(/_/g, ' ')}</span>
                </div>
              ))}
            </div>

            <h4 className="font-bold text-[#4da6ff] mb-2">قابل للتخصيص:</h4>
            <div className="flex flex-wrap gap-1">
              {config.configurable_fields?.map((f: string) => (
                <span key={f} className="px-2 py-1 bg-green-500/10 text-green-400 text-xs rounded-lg border border-green-500/20">
                  {f.replace(/_/g, ' ')}
                </span>
              ))}
            </div>

            <button
              onClick={() => window.location.href = '/pricing'}
              className="w-full mt-6 py-3 bg-gradient-to-r from-[#0052FF] to-[#0A58CA] text-white font-bold rounded-xl"
            >
              احسب تسعير هذا القالب →
            </button>
          </div>
        </div>
      )}

      {/* Haraj Legal Disclaimer */}
      <div className="mt-8 bg-yellow-500/5 border border-yellow-500/20 rounded-2xl p-4">
        <h4 className="font-bold text-yellow-400 mb-2">⚠️ إخلاء مسؤولية — الأفراد والحراج</h4>
        <p className="text-xs text-gray-400 leading-relaxed">
          المنصة أداة تقنية تسهيلية فقط. لا تتحمل المنصة أي مسؤولية قانونية عن المعاملات التجارية بين البائعين الأفراد والمشترين.
          يتحمل البائع الفرد كامل المسؤولية القانونية عن صحة المنتجات المعروضة وجودتها ومطابقتها للوصف.
          هذا الإخلاء متوافق مع أنظمة منصات الحراج في المملكة العربية السعودية.
        </p>
      </div>
    </div>
  );
}
