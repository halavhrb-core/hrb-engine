import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Brain, Plus, CheckCircle, XCircle, Clock, AlertTriangle, Eye, EyeOff, Trash2, Activity } from "lucide-react";
import { toast } from "sonner";

type ProviderType = 'openai' | 'gemini' | 'claude' | 'deepseek' | 'manus' | 'codex' | 'custom';

interface ProviderMeta { label: string; color: string; endpoint: string; models: string[] }
const PROVIDER_META: Record<ProviderType, ProviderMeta> = {
  openai:   { label: 'OpenAI API',       color: 'bg-green-500/10 border-green-500/30 text-green-400',   endpoint: 'https://api.openai.com/v1', models: ['gpt-4o','gpt-4o-mini','gpt-4-turbo','gpt-3.5-turbo'] },
  gemini:   { label: 'Google Gemini',    color: 'bg-blue-500/10 border-blue-500/30 text-blue-400',     endpoint: 'https://generativelanguage.googleapis.com/v1beta', models: ['gemini-1.5-pro','gemini-1.5-flash','gemini-pro'] },
  claude:   { label: 'Anthropic Claude', color: 'bg-orange-500/10 border-orange-500/30 text-orange-400', endpoint: 'https://api.anthropic.com/v1', models: ['claude-3-5-sonnet','claude-3-opus','claude-3-haiku'] },
  deepseek: { label: 'DeepSeek',         color: 'bg-purple-500/10 border-purple-500/30 text-purple-400', endpoint: 'https://api.deepseek.com/v1', models: ['deepseek-chat','deepseek-coder'] },
  manus:    { label: 'Manus AI',         color: 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400',     endpoint: '', models: ['manus-default'] },
  codex:    { label: 'OpenAI Codex',     color: 'bg-yellow-500/10 border-yellow-500/30 text-yellow-400', endpoint: 'https://api.openai.com/v1', models: ['code-davinci-002'] },
  custom:   { label: 'مزود مخصص',       color: 'bg-gray-500/10 border-gray-500/30 text-gray-400',     endpoint: '', models: [] },
};

export default function AIProvidersPage() {
  const [showAddForm, setShowAddForm] = useState(false);
  const [showKeyInput, setShowKeyInput] = useState<number | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [newProvider, setNewProvider] = useState<{
    name: string; provider_type: ProviderType; display_name: string;
    api_endpoint: string; model_name: string; max_tokens: number;
    temperature: number; cost_per_1k_tokens: number; monthly_budget_sar: number;
  }>({
    name: '', provider_type: 'openai', display_name: 'OpenAI API',
    api_endpoint: 'https://api.openai.com/v1', model_name: 'gpt-4o',
    max_tokens: 4096, temperature: 0.7, cost_per_1k_tokens: 0, monthly_budget_sar: 0,
  });

  const { data: providers, refetch } = trpc.aiProviders.list.useQuery();
  const createMut = trpc.aiProviders.create.useMutation({
    onSuccess: () => { refetch(); setShowAddForm(false); toast.success('تم إضافة المزود'); }
  });
  const updateMut = trpc.aiProviders.update.useMutation({
    onSuccess: () => { refetch(); toast.success('تم التحديث'); }
  });
  const deleteMut = trpc.aiProviders.delete.useMutation({
    onSuccess: () => { refetch(); toast.success('تم تعطيل المزود'); }
  });
  const testMut = trpc.aiProviders.testConnection.useMutation({
    onSuccess: (r) => { refetch(); if (r.success) toast.success(r.message); else toast.error(r.message); }
  });
  const saveKeyMut = trpc.aiProviders.saveApiKey.useMutation({
    onSuccess: (r) => { refetch(); if (r.success) { setShowKeyInput(null); setApiKey(''); toast.success(r.message); } else toast.error(r.message); }
  });

  const statusIcon = (s: string) =>
    s === 'success' ? <CheckCircle className="w-4 h-4 text-green-400" />
    : s === 'failed' ? <XCircle className="w-4 h-4 text-red-400" />
    : <Clock className="w-4 h-4 text-gray-400" />;

  const handleProviderTypeChange = (pt: ProviderType) => {
    const meta = PROVIDER_META[pt];
    setNewProvider(p => ({
      ...p, provider_type: pt,
      api_endpoint: meta.endpoint,
      display_name: meta.label,
      model_name: meta.models[0] || '',
    }));
  };

  return (
    <div className="min-h-screen pb-20" dir="rtl" style={{ background: 'oklch(0.09 0.025 255)' }}>
      <div className="sticky top-0 z-10 px-4 py-4 border-b" style={{ background: 'oklch(0.13 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }}>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <Brain className="w-5 h-5 text-cyan-400" />
              سجل مزودي الذكاء الاصطناعي
            </h1>
            <p className="text-xs mt-0.5" style={{ color: 'oklch(0.60 0.01 240)' }}>
              اختر المزود والنموذج لكل مهمة — لا يُستخدم أي مزود تلقائياً
            </p>
          </div>
          <button onClick={() => setShowAddForm(true)}
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-bold text-white"
            style={{ background: 'linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))' }}>
            <Plus className="w-4 h-4" /> إضافة مزود
          </button>
        </div>
      </div>

      <div className="mx-4 mt-4 p-3 rounded-xl border flex items-start gap-2"
        style={{ background: 'oklch(0.65 0.15 75 / 0.08)', borderColor: 'oklch(0.65 0.15 75 / 0.3)' }}>
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'oklch(0.65 0.15 75)' }} />
        <p className="text-xs" style={{ color: 'oklch(0.75 0.12 75)' }}>
          <strong>قاعدة التكلفة:</strong> لا يُستدعى أي API مدفوع تلقائياً. المفاتيح تُشفّر على الخادم ولا يظهر منها بعد الحفظ إلا آخر أربعة أحرف.
        </p>
      </div>

      {showAddForm && (
        <div className="mx-4 mt-4 p-4 rounded-2xl border" style={{ background: 'oklch(0.13 0.03 255)', borderColor: 'oklch(0.42 0.22 264 / 0.4)' }}>
          <h3 className="font-bold text-white mb-3">إضافة مزود جديد</h3>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-gray-400 block mb-1">نوع المزود</label>
              <select value={newProvider.provider_type}
                onChange={e => handleProviderTypeChange(e.target.value as ProviderType)}
                className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }}>
                {(Object.keys(PROVIDER_META) as ProviderType[]).map(k => (
                  <option key={k} value={k}>{PROVIDER_META[k].label}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-gray-400 block mb-1">الاسم الداخلي *</label>
                <input value={newProvider.name} onChange={e => setNewProvider(p => ({ ...p, name: e.target.value }))}
                  placeholder="مثال: gpt4-main" className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                  style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }} />
              </div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">الاسم المعروض</label>
                <input value={newProvider.display_name} onChange={e => setNewProvider(p => ({ ...p, display_name: e.target.value }))}
                  className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                  style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }} />
              </div>
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">النموذج</label>
              {PROVIDER_META[newProvider.provider_type].models.length > 0 ? (
                <select value={newProvider.model_name} onChange={e => setNewProvider(p => ({ ...p, model_name: e.target.value }))}
                  className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                  style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }}>
                  {PROVIDER_META[newProvider.provider_type].models.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              ) : (
                <input value={newProvider.model_name} onChange={e => setNewProvider(p => ({ ...p, model_name: e.target.value }))}
                  placeholder="أدخل اسم النموذج" className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                  style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }} />
              )}
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">API Endpoint</label>
              <input value={newProvider.api_endpoint} onChange={e => setNewProvider(p => ({ ...p, api_endpoint: e.target.value }))}
                placeholder="https://api.example.com/v1" className="w-full rounded-lg px-3 py-2 text-sm text-white border font-mono"
                style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-gray-400 block mb-1">الميزانية الشهرية (ر.س)</label>
                <input type="number" min={0} value={newProvider.monthly_budget_sar}
                  onChange={e => setNewProvider(p => ({ ...p, monthly_budget_sar: Number(e.target.value) }))}
                  className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                  style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }} />
              </div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">تكلفة/1000 رمز ($)</label>
                <input type="number" min={0} step={0.001} value={newProvider.cost_per_1k_tokens}
                  onChange={e => setNewProvider(p => ({ ...p, cost_per_1k_tokens: Number(e.target.value) }))}
                  className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                  style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }} />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => createMut.mutate({
                  name: newProvider.name,
                  provider_type: newProvider.provider_type,
                  display_name: newProvider.display_name,
                  api_endpoint: newProvider.api_endpoint || undefined,
                  model_name: newProvider.model_name || undefined,
                  max_tokens: newProvider.max_tokens,
                  temperature: newProvider.temperature,
                  cost_per_1k_tokens: newProvider.cost_per_1k_tokens,
                  monthly_budget_sar: newProvider.monthly_budget_sar,
                })}
                disabled={!newProvider.name || createMut.isPending}
                className="flex-1 py-2 rounded-xl font-bold text-sm text-white disabled:opacity-50"
                style={{ background: 'linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))' }}>
                {createMut.isPending ? 'جاري الحفظ...' : 'حفظ المزود'}
              </button>
              <button onClick={() => setShowAddForm(false)} className="px-4 py-2 rounded-xl text-sm text-gray-400 border"
                style={{ borderColor: 'oklch(0.22 0.04 255)' }}>إلغاء</button>
            </div>
          </div>
        </div>
      )}

      <div className="p-4 space-y-3">
        {(!providers || providers.length === 0) && (
          <div className="text-center py-12">
            <Brain className="w-12 h-12 mx-auto mb-3 text-gray-600" />
            <p className="text-gray-500 text-sm">لا يوجد مزودون — أضف مزوداً للبدء</p>
            <p className="text-gray-600 text-xs mt-1">لا يُستدعى أي API حتى تضيف مزوداً وتفعّله يدوياً</p>
          </div>
        )}
        {providers?.map(p => {
          const meta = PROVIDER_META[p.provider_type as ProviderType] || PROVIDER_META.custom;
          return (
            <div key={p.id} className="rounded-2xl border p-4"
              style={{ background: 'oklch(0.13 0.03 255)', borderColor: p.is_active ? 'oklch(0.42 0.22 264 / 0.4)' : 'oklch(0.22 0.04 255)' }}>
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${meta.color}`}>{meta.label}</span>
                  {p.is_default && <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-500/10 border border-yellow-500/30 text-yellow-400">افتراضي</span>}
                  {p.is_active
                    ? <span className="text-xs px-2 py-0.5 rounded-full bg-green-500/10 border border-green-500/30 text-green-400">مفعّل</span>
                    : <span className="text-xs px-2 py-0.5 rounded-full bg-gray-500/10 border border-gray-500/30 text-gray-400">معطّل</span>}
                </div>
                {statusIcon(p.last_test_status)}
              </div>
              <h3 className="font-bold text-white text-sm">{p.display_name}</h3>
              <p className="text-xs text-gray-400 mt-0.5">{p.model_name || 'لم يُحدد نموذج'}</p>
              {p.last_test_message && (
                <p className="text-xs mt-2 px-2 py-1 rounded-lg" style={{ background: 'oklch(0.18 0.03 255)', color: 'oklch(0.60 0.01 240)' }}>
                  {p.last_test_message}
                </p>
              )}
              <div className="grid grid-cols-3 gap-2 mt-3">
                {[
                  { label: 'الطلبات', value: String(p.total_requests), color: 'text-white' },
                  { label: 'الميزانية', value: `${p.monthly_budget_sar} ر.س`, color: 'text-yellow-400' },
                  { label: 'المنفق', value: `${Number(p.monthly_spent_sar).toFixed(2)} ر.س`, color: 'text-red-400' },
                ].map(stat => (
                  <div key={stat.label} className="text-center p-2 rounded-lg" style={{ background: 'oklch(0.18 0.03 255)' }}>
                    <p className="text-xs text-gray-400">{stat.label}</p>
                    <p className={`font-bold text-sm ${stat.color}`}>{stat.value}</p>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 mt-3">
                <button onClick={() => testMut.mutate({ providerId: p.id })} disabled={testMut.isPending}
                  className="flex-1 py-1.5 rounded-lg text-xs font-medium border flex items-center justify-center gap-1"
                  style={{ borderColor: 'oklch(0.42 0.22 264 / 0.4)', color: 'oklch(0.55 0.20 264)' }}>
                  <Activity className="w-3 h-3" /> فحص الإعداد
                </button>
                <button onClick={() => setShowKeyInput(showKeyInput === p.id ? null : p.id)}
                  className="flex-1 py-1.5 rounded-lg text-xs font-medium border flex items-center justify-center gap-1"
                  style={{ borderColor: 'oklch(0.65 0.15 75 / 0.3)', color: 'oklch(0.65 0.15 75)' }}>
                  {showKeyInput === p.id ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  {showKeyInput === p.id ? 'إخفاء' : 'تعيين مفتاح'}
                </button>
                <button onClick={() => updateMut.mutate({ id: p.id, is_active: !p.is_active })}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border"
                  style={{ borderColor: 'oklch(0.22 0.04 255)', color: p.is_active ? 'oklch(0.58 0.22 25)' : 'oklch(0.55 0.18 145)' }}>
                  {p.is_active ? 'تعطيل' : 'تفعيل'}
                </button>
                <button onClick={() => { if (confirm('تعطيل المزود؟')) deleteMut.mutate({ id: p.id }); }}
                  className="px-2 py-1.5 rounded-lg border"
                  style={{ borderColor: 'oklch(0.22 0.04 255)', color: 'oklch(0.58 0.22 25)' }}>
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
              {showKeyInput === p.id && (
                <div className="mt-3 p-3 rounded-xl border" style={{ background: 'oklch(0.09 0.025 255)', borderColor: 'oklch(0.65 0.15 75 / 0.3)' }}>
                  <p className="text-xs text-yellow-400 mb-2">🔐 أدخل المفتاح الكامل؛ سيُشفّر على الخادم ويظهر آخر 4 أحرف فقط</p>
                  <div className="flex gap-2">
                    <input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)}
                      placeholder="أدخل مفتاح API الكامل"
                      className="flex-1 rounded-lg px-3 py-2 text-sm text-white border font-mono"
                      style={{ background: 'oklch(0.13 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }} />
                    <button onClick={() => saveKeyMut.mutate({ provider_id: p.id, api_key: apiKey })}
                      disabled={apiKey.length < 8 || saveKeyMut.isPending}
                      className="px-3 py-2 rounded-lg text-xs font-bold text-white disabled:opacity-50"
                      style={{ background: 'oklch(0.42 0.22 264)' }}>تأكيد</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
