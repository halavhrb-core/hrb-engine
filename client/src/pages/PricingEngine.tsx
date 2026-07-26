import { useState, useEffect } from 'react';

const API = '/api/v1/pricing';

interface Tier {
  id: string;
  label_ar: string;
  base_price: number;
  limits: { users: number; branches: number; vehicles: number; modules: number };
}

interface Template {
  id: string;
  label: { ar: string; en: string };
  modules: string[];
  module_count: number;
}

interface PricingResult {
  id: string;
  tier: string;
  template: string;
  base_price: number;
  modules_fee: number;
  modules_included: string[];
  extra_modules_fee: number;
  sla_fee: number;
  overage_users_fee: number;
  overage_branches_fee: number;
  overage_vehicles_fee: number;
  subtotal_monthly: number;
  vat_15: number;
  total_monthly: number;
  setup_fee: number;
  setup_breakdown: Record<string, number>;
  discount_amount: number;
  trial_days: number;
  first_payment_date: string;
}

export default function PricingEngine() {
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedTier, setSelectedTier] = useState('startup');
  const [selectedTemplate, setSelectedTemplate] = useState('logistics');
  const [slaLevel, setSlaLevel] = useState('basic');
  const [extraUsers, setExtraUsers] = useState(0);
  const [extraBranches, setExtraBranches] = useState(0);
  const [extraVehicles, setExtraVehicles] = useState(0);
  const [discountCode, setDiscountCode] = useState('');
  const [trialDays, setTrialDays] = useState(0);
  const [includeSetup, setIncludeSetup] = useState(false);
  const [result, setResult] = useState<PricingResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'calculator' | 'quotations' | 'packages' | 'audit'>('calculator');
  const [quotations, setQuotations] = useState<any[]>([]);
  const [auditEntries, setAuditEntries] = useState<any[]>([]);

  useEffect(() => {
    fetch(`${API}/tiers`).then(r => r.json()).then(d => setTiers(d.tiers || [])).catch(() => {});
    fetch(`${API}/templates`).then(r => r.json()).then(d => setTemplates(d.templates || [])).catch(() => {});
  }, []);

  const calculate = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/calculate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tier: selectedTier,
          template: selectedTemplate,
          sla_level: slaLevel,
          extra_users: extraUsers,
          extra_branches: extraBranches,
          extra_vehicles: extraVehicles,
          discount_code: discountCode || undefined,
          trial_days: trialDays,
          include_setup: includeSetup,
          setup_services: includeSetup ? ['onboarding', 'training'] : [],
          extra_modules: [],
        }),
      });
      if (!res.ok) throw new Error('Calculation failed');
      const data = await res.json();
      setResult(data);
    } catch (e) {
      alert('فشل حساب التسعير — تأكد من تشغيل الخادم');
    }
    setLoading(false);
  };

  const generateQuotation = async () => {
    if (!result) return;
    const name = prompt('اسم العميل:');
    const cr = prompt('رقم السجل التجاري:');
    const email = prompt('البريد الإلكتروني:');
    const phone = prompt('رقم الجوال:');
    if (!name || !email) return;
    try {
      const res = await fetch(`${API}/quotation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pricing_id: result.id,
          client_name: name,
          client_cr: cr || '',
          client_email: email,
          client_phone: phone || '',
          validity_days: 30,
          payment_terms: 'net_30',
        }),
      });
      if (!res.ok) throw new Error('Failed');
      alert('✅ تم إنشاء عرض السعر بنجاح');
      loadQuotations();
    } catch {
      alert('فشل إنشاء عرض السعر');
    }
  };

  const loadQuotations = async () => {
    try {
      const res = await fetch(`${API}/quotations`);
      const data = await res.json();
      setQuotations(data.quotations || []);
    } catch {}
  };

  const loadAudit = async () => {
    try {
      const res = await fetch(`${API}/audit-log`);
      const data = await res.json();
      setAuditEntries(data.entries || []);
    } catch {}
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0a1628] via-[#0d2137] to-[#0a1628] text-white p-4 md:p-8">
      {/* Header */}
      <div className="text-center mb-8">
        <h1 className="text-3xl md:text-4xl font-bold bg-gradient-to-r from-[#0052FF] to-[#4da6ff] bg-clip-text text-transparent">
          محرك التسعير — HRB ENGINE
        </h1>
        <p className="text-gray-400 mt-2">حاسبة التسعير الديناميكية | 16 قالب قطاعي | 5 شرائح</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
        {[
          { id: 'calculator' as const, label: 'حاسبة التسعير' },
          { id: 'quotations' as const, label: 'عروض الأسعار' },
          { id: 'packages' as const, label: 'الباقات' },
          { id: 'audit' as const, label: 'سجل التدقيق' },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => {
              setActiveTab(tab.id);
              if (tab.id === 'quotations') loadQuotations();
              if (tab.id === 'audit') loadAudit();
            }}
            className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-all ${
              activeTab === tab.id
                ? 'bg-[#0052FF] text-white shadow-lg shadow-blue-500/30'
                : 'bg-white/5 text-gray-400 hover:bg-white/10'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Calculator Tab */}
      {activeTab === 'calculator' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Configuration Panel */}
          <div className="space-y-4">
            {/* Tier Selection */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
              <h3 className="text-lg font-bold text-[#4da6ff] mb-4">الشريحة</h3>
              <div className="grid grid-cols-1 gap-2">
                {tiers.map(tier => (
                  <button
                    key={tier.id}
                    onClick={() => setSelectedTier(tier.id)}
                    className={`p-3 rounded-xl text-right transition-all ${
                      selectedTier === tier.id
                        ? 'bg-[#0052FF]/20 border-2 border-[#0052FF] shadow-lg'
                        : 'bg-white/5 border border-white/10 hover:border-[#0052FF]/50'
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className="text-[#4da6ff] font-bold">{tier.base_price} ر.س</span>
                      <span className="font-medium">{tier.label_ar}</span>
                    </div>
                    <div className="text-xs text-gray-500 mt-1 text-left">
                      {tier.limits.users === -1 ? '∞' : tier.limits.users} مستخدم | {tier.limits.branches === -1 ? '∞' : tier.limits.branches} فرع | {tier.limits.vehicles === -1 ? '∞' : tier.limits.vehicles} مركبة
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Template Selection */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
              <h3 className="text-lg font-bold text-[#4da6ff] mb-4">القالب القطاعي</h3>
              <select
                value={selectedTemplate}
                onChange={e => setSelectedTemplate(e.target.value)}
                className="w-full bg-[#0d2137] border border-white/20 rounded-xl p-3 text-white"
              >
                {templates.map(t => (
                  <option key={t.id} value={t.id}>{t.label?.ar || t.id} ({t.module_count} وحدة)</option>
                ))}
              </select>
            </div>

            {/* SLA */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
              <h3 className="text-lg font-bold text-[#4da6ff] mb-4">مستوى الدعم (SLA)</h3>
              <div className="grid grid-cols-2 gap-2">
                {['basic', 'standard', 'premium', 'enterprise'].map(level => (
                  <button
                    key={level}
                    onClick={() => setSlaLevel(level)}
                    className={`p-2 rounded-lg text-sm transition-all ${
                      slaLevel === level
                        ? 'bg-[#0052FF] text-white'
                        : 'bg-white/5 text-gray-400 hover:bg-white/10'
                    }`}
                  >
                    {level === 'basic' ? 'أساسي' : level === 'standard' ? 'قياسي' : level === 'premium' ? 'متقدم' : 'مؤسسي'}
                  </button>
                ))}
              </div>
            </div>

            {/* Extras */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
              <h3 className="text-lg font-bold text-[#4da6ff] mb-4">موارد إضافية</h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <input type="number" min="0" value={extraUsers} onChange={e => setExtraUsers(+e.target.value)}
                    className="w-20 bg-[#0d2137] border border-white/20 rounded-lg p-2 text-white text-center" />
                  <span>مستخدمون إضافيون (25 ر.س/مستخدم)</span>
                </div>
                <div className="flex items-center justify-between">
                  <input type="number" min="0" value={extraBranches} onChange={e => setExtraBranches(+e.target.value)}
                    className="w-20 bg-[#0d2137] border border-white/20 rounded-lg p-2 text-white text-center" />
                  <span>فروع إضافية (150 ر.س/فرع)</span>
                </div>
                <div className="flex items-center justify-between">
                  <input type="number" min="0" value={extraVehicles} onChange={e => setExtraVehicles(+e.target.value)}
                    className="w-20 bg-[#0d2137] border border-white/20 rounded-lg p-2 text-white text-center" />
                  <span>مركبات إضافية (30 ر.س/مركبة)</span>
                </div>
              </div>
            </div>

            {/* Discount & Trial */}
            <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
              <h3 className="text-lg font-bold text-[#4da6ff] mb-4">خصم وتجربة</h3>
              <div className="space-y-3">
                <input
                  type="text"
                  placeholder="كود الخصم (مثال: BURG2026)"
                  value={discountCode}
                  onChange={e => setDiscountCode(e.target.value)}
                  className="w-full bg-[#0d2137] border border-white/20 rounded-xl p-3 text-white"
                />
                <div className="flex items-center justify-between">
                  <input type="number" min="0" max="90" value={trialDays} onChange={e => setTrialDays(+e.target.value)}
                    className="w-20 bg-[#0d2137] border border-white/20 rounded-lg p-2 text-white text-center" />
                  <span>أيام التجربة المجانية</span>
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={includeSetup} onChange={e => setIncludeSetup(e.target.checked)}
                    className="w-5 h-5 rounded" />
                  <span>تضمين رسوم التأسيس</span>
                </label>
              </div>
            </div>

            {/* Calculate Button */}
            <button
              onClick={calculate}
              disabled={loading}
              className="w-full py-4 bg-gradient-to-r from-[#0052FF] to-[#0A58CA] text-white font-bold text-lg rounded-2xl shadow-lg shadow-blue-500/30 hover:shadow-blue-500/50 transition-all disabled:opacity-50"
            >
              {loading ? '⏳ جاري الحساب...' : '💰 احسب التسعير'}
            </button>
          </div>

          {/* Results Panel */}
          <div>
            {result ? (
              <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6 sticky top-4">
                <h3 className="text-xl font-bold text-center mb-6 text-[#4da6ff]">تفاصيل التسعير</h3>
                
                <div className="space-y-3">
                  <div className="flex justify-between border-b border-white/10 pb-2">
                    <span className="text-[#4da6ff]">{result.base_price} ر.س</span>
                    <span>السعر الأساسي</span>
                  </div>
                  <div className="flex justify-between border-b border-white/10 pb-2">
                    <span className="text-[#4da6ff]">{result.modules_fee} ر.س</span>
                    <span>رسوم الوحدات ({result.modules_included.length})</span>
                  </div>
                  {result.extra_modules_fee > 0 && (
                    <div className="flex justify-between border-b border-white/10 pb-2">
                      <span className="text-yellow-400">{result.extra_modules_fee} ر.س</span>
                      <span>وحدات إضافية</span>
                    </div>
                  )}
                  <div className="flex justify-between border-b border-white/10 pb-2">
                    <span className="text-[#4da6ff]">{result.sla_fee} ر.س</span>
                    <span>رسوم الدعم (SLA)</span>
                  </div>
                  {result.overage_users_fee > 0 && (
                    <div className="flex justify-between border-b border-white/10 pb-2">
                      <span className="text-yellow-400">{result.overage_users_fee} ر.س</span>
                      <span>مستخدمون إضافيون</span>
                    </div>
                  )}
                  {result.overage_branches_fee > 0 && (
                    <div className="flex justify-between border-b border-white/10 pb-2">
                      <span className="text-yellow-400">{result.overage_branches_fee} ر.س</span>
                      <span>فروع إضافية</span>
                    </div>
                  )}
                  {result.overage_vehicles_fee > 0 && (
                    <div className="flex justify-between border-b border-white/10 pb-2">
                      <span className="text-yellow-400">{result.overage_vehicles_fee} ر.س</span>
                      <span>مركبات إضافية</span>
                    </div>
                  )}
                  {result.discount_amount > 0 && (
                    <div className="flex justify-between border-b border-white/10 pb-2">
                      <span className="text-green-400">-{result.discount_amount} ر.س</span>
                      <span>الخصم</span>
                    </div>
                  )}
                  <div className="flex justify-between border-b border-white/10 pb-2">
                    <span>{result.subtotal_monthly.toFixed(2)} ر.س</span>
                    <span>المجموع قبل الضريبة</span>
                  </div>
                  <div className="flex justify-between border-b border-white/10 pb-2">
                    <span className="text-red-400">{result.vat_15.toFixed(2)} ر.س</span>
                    <span>ضريبة القيمة المضافة (15%)</span>
                  </div>
                  {result.setup_fee > 0 && (
                    <div className="flex justify-between border-b border-white/10 pb-2">
                      <span className="text-orange-400">{result.setup_fee} ر.س</span>
                      <span>رسوم التأسيس (مرة واحدة)</span>
                    </div>
                  )}
                  
                  {/* Total */}
                  <div className="flex justify-between pt-4 border-t-2 border-[#0052FF]">
                    <span className="text-2xl font-bold text-[#0052FF]">{result.total_monthly.toFixed(2)} ر.س</span>
                    <span className="text-lg font-bold">الإجمالي الشهري</span>
                  </div>

                  {result.trial_days > 0 && (
                    <div className="bg-green-500/10 border border-green-500/30 rounded-xl p-3 text-center mt-4">
                      <span className="text-green-400">🎁 فترة تجربة مجانية: {result.trial_days} يوم</span>
                      <br />
                      <span className="text-xs text-gray-400">أول دفعة: {result.first_payment_date}</span>
                    </div>
                  )}

                  {/* Included Modules */}
                  <div className="mt-4">
                    <h4 className="text-sm font-bold text-gray-400 mb-2">الوحدات المضمنة:</h4>
                    <div className="flex flex-wrap gap-1">
                      {result.modules_included.map(m => (
                        <span key={m} className="px-2 py-1 bg-[#0052FF]/20 text-[#4da6ff] text-xs rounded-lg">
                          {m.replace(/_/g, ' ')}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Generate Quotation */}
                  <button
                    onClick={generateQuotation}
                    className="w-full mt-4 py-3 bg-gradient-to-r from-green-600 to-green-700 text-white font-bold rounded-xl hover:shadow-lg transition-all"
                  >
                    📄 إنشاء عرض سعر رسمي
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-12 text-center">
                <div className="text-6xl mb-4">💰</div>
                <h3 className="text-xl font-bold text-gray-400">اختر الإعدادات واضغط "احسب التسعير"</h3>
                <p className="text-gray-500 mt-2">سيظهر التفصيل الكامل هنا</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quotations Tab */}
      {activeTab === 'quotations' && (
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
          <h3 className="text-xl font-bold text-[#4da6ff] mb-4">عروض الأسعار المُنشأة</h3>
          {quotations.length === 0 ? (
            <p className="text-gray-400 text-center py-8">لا توجد عروض أسعار بعد — أنشئ واحداً من حاسبة التسعير</p>
          ) : (
            <div className="space-y-3">
              {quotations.map((q: any) => (
                <div key={q.id} className="bg-white/5 border border-white/10 rounded-xl p-4">
                  <div className="flex justify-between items-center">
                    <span className="text-[#4da6ff] font-bold">{q.pricing?.total_monthly?.toFixed(2)} ر.س/شهر</span>
                    <span className="font-medium">{q.client?.name}</span>
                  </div>
                  <div className="text-xs text-gray-500 mt-1">
                    سجل تجاري: {q.client?.cr} | صالح حتى: {q.valid_until} | الحالة: {q.status}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Packages Tab */}
      {activeTab === 'packages' && (
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
          <h3 className="text-xl font-bold text-[#4da6ff] mb-4">الباقات المتاحة</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {tiers.map(tier => (
              <div key={tier.id} className="bg-gradient-to-b from-[#0052FF]/10 to-transparent border border-[#0052FF]/30 rounded-2xl p-6 text-center">
                <h4 className="text-lg font-bold">{tier.label_ar}</h4>
                <div className="text-3xl font-bold text-[#0052FF] my-3">{tier.base_price} <span className="text-sm">ر.س/شهر</span></div>
                <ul className="text-sm text-gray-400 space-y-1 text-right">
                  <li>• {tier.limits.users === -1 ? 'غير محدود' : tier.limits.users} مستخدم</li>
                  <li>• {tier.limits.branches === -1 ? 'غير محدود' : tier.limits.branches} فرع</li>
                  <li>• {tier.limits.vehicles === -1 ? 'غير محدود' : tier.limits.vehicles} مركبة</li>
                  <li>• {tier.limits.modules === -1 ? 'جميع' : tier.limits.modules} وحدة</li>
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Audit Tab */}
      {activeTab === 'audit' && (
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
          <h3 className="text-xl font-bold text-[#4da6ff] mb-4">سجل التدقيق</h3>
          {auditEntries.length === 0 ? (
            <p className="text-gray-400 text-center py-8">لا توجد سجلات بعد</p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {auditEntries.map((entry: any, i: number) => (
                <div key={i} className="bg-white/5 border border-white/10 rounded-lg p-3 flex justify-between items-center">
                  <span className="text-xs text-gray-500">{entry.timestamp?.slice(0, 19)}</span>
                  <span className="text-sm">
                    <span className="px-2 py-0.5 bg-[#0052FF]/20 text-[#4da6ff] rounded text-xs">{entry.action}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
