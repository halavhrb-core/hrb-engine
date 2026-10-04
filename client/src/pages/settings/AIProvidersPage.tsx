import { useState } from "react";
import { trpc } from "@/lib/trpc";
import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle,
  CircleDollarSign,
  Clock,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

type ProviderType =
  | "openai"
  | "gemini"
  | "claude"
  | "deepseek"
  | "manus"
  | "codex"
  | "custom";
type PricingMode = "token" | "request" | "minute";

interface ProviderMeta {
  label: string;
  color: string;
  endpoint: string;
  models: string[];
}

const PROVIDER_META: Record<ProviderType, ProviderMeta> = {
  openai: {
    label: "OpenAI API",
    color: "bg-green-500/10 border-green-500/30 text-green-400",
    endpoint: "https://api.openai.com/v1",
    models: ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo", "gpt-3.5-turbo"],
  },
  gemini: {
    label: "Google Gemini",
    color: "bg-blue-500/10 border-blue-500/30 text-blue-400",
    endpoint: "https://generativelanguage.googleapis.com/v1beta",
    models: ["gemini-1.5-pro", "gemini-1.5-flash", "gemini-pro"],
  },
  claude: {
    label: "Anthropic Claude",
    color: "bg-orange-500/10 border-orange-500/30 text-orange-400",
    endpoint: "https://api.anthropic.com/v1",
    models: ["claude-3-5-sonnet", "claude-3-opus", "claude-3-haiku"],
  },
  deepseek: {
    label: "DeepSeek",
    color: "bg-purple-500/10 border-purple-500/30 text-purple-400",
    endpoint: "https://api.deepseek.com/v1",
    models: ["deepseek-chat", "deepseek-coder"],
  },
  manus: {
    label: "Manus AI",
    color: "bg-cyan-500/10 border-cyan-500/30 text-cyan-400",
    endpoint: "",
    models: ["manus-default"],
  },
  codex: {
    label: "OpenAI Codex",
    color: "bg-yellow-500/10 border-yellow-500/30 text-yellow-400",
    endpoint: "https://api.openai.com/v1",
    models: ["code-davinci-002"],
  },
  custom: {
    label: "مزود مخصص",
    color: "bg-gray-500/10 border-gray-500/30 text-gray-400",
    endpoint: "",
    models: [],
  },
};

interface PricingDraft {
  pricing_mode: PricingMode;
  cost_per_1k_tokens: number;
  cost_per_request_sar: number;
  cost_per_minute_sar: number;
  input_cost_per_1m_tokens_sar: number;
  output_cost_per_1m_tokens_sar: number;
}

const EMPTY_PRICING: PricingDraft = {
  pricing_mode: "token",
  cost_per_1k_tokens: 0,
  cost_per_request_sar: 0,
  cost_per_minute_sar: 0,
  input_cost_per_1m_tokens_sar: 0,
  output_cost_per_1m_tokens_sar: 0,
};

function pricingLabel(mode: string) {
  if (mode === "request") return "لكل طلب";
  if (mode === "minute") return "لكل دقيقة";
  return "حسب التوكن";
}

export default function AIProvidersPage() {
  const [showAddForm, setShowAddForm] = useState(false);
  const [showKeyInput, setShowKeyInput] = useState<number | null>(null);
  const [showPricingInput, setShowPricingInput] = useState<number | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [pricingDraft, setPricingDraft] = useState<PricingDraft>(EMPTY_PRICING);
  const [newProvider, setNewProvider] = useState<{
    name: string;
    provider_type: ProviderType;
    display_name: string;
    api_endpoint: string;
    model_name: string;
    max_tokens: number;
    temperature: number;
    pricing_mode: PricingMode;
    cost_per_1k_tokens: number;
    cost_per_request_sar: number;
    cost_per_minute_sar: number;
    input_cost_per_1m_tokens_sar: number;
    output_cost_per_1m_tokens_sar: number;
    monthly_budget_sar: number;
  }>({
    name: "",
    provider_type: "openai",
    display_name: "OpenAI API",
    api_endpoint: "https://api.openai.com/v1",
    model_name: "gpt-4o",
    max_tokens: 4096,
    temperature: 0.7,
    ...EMPTY_PRICING,
    monthly_budget_sar: 0,
  });

  const { data: providers, refetch } = trpc.aiProviders.list.useQuery();
  const createMut = trpc.aiProviders.create.useMutation({
    onSuccess: () => {
      refetch();
      setShowAddForm(false);
      toast.success("تم إضافة المزود");
    },
  });
  const updateMut = trpc.aiProviders.update.useMutation({
    onSuccess: () => {
      refetch();
      toast.success("تم التحديث");
    },
  });
  const deleteMut = trpc.aiProviders.delete.useMutation({
    onSuccess: () => {
      refetch();
      toast.success("تم تعطيل المزود");
    },
  });
  const testMut = trpc.aiProviders.testConnection.useMutation({
    onSuccess: (result) => {
      refetch();
      if (result.success) toast.success(result.message);
      else toast.error(result.message);
    },
  });
  const saveKeyMut = trpc.aiProviders.saveApiKey.useMutation({
    onSuccess: (result) => {
      refetch();
      if (result.success) {
        setShowKeyInput(null);
        setApiKey("");
        toast.success(result.message);
      } else {
        toast.error(result.message);
      }
    },
  });

  const statusIcon = (status: string) =>
    status === "success" ? (
      <CheckCircle className="w-4 h-4 text-green-400" />
    ) : status === "failed" ? (
      <XCircle className="w-4 h-4 text-red-400" />
    ) : (
      <Clock className="w-4 h-4 text-gray-400" />
    );

  const handleProviderTypeChange = (providerType: ProviderType) => {
    const meta = PROVIDER_META[providerType];
    setNewProvider((provider) => ({
      ...provider,
      provider_type: providerType,
      api_endpoint: meta.endpoint,
      display_name: meta.label,
      model_name: meta.models[0] || "",
    }));
  };

  const openPricing = (provider: NonNullable<typeof providers>[number]) => {
    setShowPricingInput(showPricingInput === provider.id ? null : provider.id);
    setPricingDraft({
      pricing_mode: provider.pricing_mode as PricingMode,
      cost_per_1k_tokens: Number(provider.cost_per_1k_tokens || 0),
      cost_per_request_sar: Number(provider.cost_per_request_sar || 0),
      cost_per_minute_sar: Number(provider.cost_per_minute_sar || 0),
      input_cost_per_1m_tokens_sar: Number(
        provider.input_cost_per_1m_tokens_sar || 0,
      ),
      output_cost_per_1m_tokens_sar: Number(
        provider.output_cost_per_1m_tokens_sar || 0,
      ),
    });
  };

  const pricingEditor = (
    draft: PricingDraft,
    setDraft: (next: PricingDraft) => void,
  ) => (
    <div className="space-y-2">
      <div>
        <label className="text-xs text-gray-400 block mb-1">طريقة احتساب التكلفة</label>
        <select
          value={draft.pricing_mode}
          onChange={(event) =>
            setDraft({ ...draft, pricing_mode: event.target.value as PricingMode })
          }
          className="w-full rounded-lg px-3 py-2 text-sm text-white border"
          style={{
            background: "oklch(0.18 0.03 255)",
            borderColor: "oklch(0.22 0.04 255)",
          }}
        >
          <option value="token">حسب التوكن</option>
          <option value="request">حسب الطلب</option>
          <option value="minute">حسب الدقيقة</option>
        </select>
      </div>
      {draft.pricing_mode === "token" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <label className="text-xs text-gray-400 block mb-1">سعر مليون توكن إدخال (ر.س)</label>
            <input
              type="number"
              min={0}
              step={0.000001}
              value={draft.input_cost_per_1m_tokens_sar}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  input_cost_per_1m_tokens_sar: Number(event.target.value),
                })
              }
              className="w-full rounded-lg px-3 py-2 text-sm text-white border"
              style={{
                background: "oklch(0.18 0.03 255)",
                borderColor: "oklch(0.22 0.04 255)",
              }}
            />
          </div>
          <div>
            <label className="text-xs text-gray-400 block mb-1">سعر مليون توكن إخراج (ر.س)</label>
            <input
              type="number"
              min={0}
              step={0.000001}
              value={draft.output_cost_per_1m_tokens_sar}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  output_cost_per_1m_tokens_sar: Number(event.target.value),
                })
              }
              className="w-full rounded-lg px-3 py-2 text-sm text-white border"
              style={{
                background: "oklch(0.18 0.03 255)",
                borderColor: "oklch(0.22 0.04 255)",
              }}
            />
          </div>
          <div>
            <label className="text-xs text-gray-400 block mb-1">سعر/1000 توكن قديم (ر.س)</label>
            <input
              type="number"
              min={0}
              step={0.000001}
              value={draft.cost_per_1k_tokens}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  cost_per_1k_tokens: Number(event.target.value),
                })
              }
              className="w-full rounded-lg px-3 py-2 text-sm text-white border"
              style={{
                background: "oklch(0.18 0.03 255)",
                borderColor: "oklch(0.22 0.04 255)",
              }}
            />
          </div>
        </div>
      )}
      {draft.pricing_mode === "request" && (
        <div>
          <label className="text-xs text-gray-400 block mb-1">سعر الطلب الواحد (ر.س)</label>
          <input
            type="number"
            min={0}
            step={0.000001}
            value={draft.cost_per_request_sar}
            onChange={(event) =>
              setDraft({ ...draft, cost_per_request_sar: Number(event.target.value) })
            }
            className="w-full rounded-lg px-3 py-2 text-sm text-white border"
            style={{
              background: "oklch(0.18 0.03 255)",
              borderColor: "oklch(0.22 0.04 255)",
            }}
          />
        </div>
      )}
      {draft.pricing_mode === "minute" && (
        <div>
          <label className="text-xs text-gray-400 block mb-1">سعر الدقيقة (ر.س)</label>
          <input
            type="number"
            min={0}
            step={0.000001}
            value={draft.cost_per_minute_sar}
            onChange={(event) =>
              setDraft({ ...draft, cost_per_minute_sar: Number(event.target.value) })
            }
            className="w-full rounded-lg px-3 py-2 text-sm text-white border"
            style={{
              background: "oklch(0.18 0.03 255)",
              borderColor: "oklch(0.22 0.04 255)",
            }}
          />
        </div>
      )}
    </div>
  );

  return (
    <div
      className="min-h-screen pb-20"
      dir="rtl"
      style={{ background: "oklch(0.09 0.025 255)" }}
    >
      <div
        className="sticky top-0 z-10 px-4 py-4 border-b"
        style={{
          background: "oklch(0.13 0.03 255)",
          borderColor: "oklch(0.22 0.04 255)",
        }}
      >
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-white flex items-center gap-2">
              <Brain className="w-5 h-5 text-cyan-400" />
              سجل مزودي الذكاء الاصطناعي
            </h1>
            <p
              className="text-xs mt-0.5"
              style={{ color: "oklch(0.60 0.01 240)" }}
            >
              المفاتيح والتسعير والميزانية في نقطة واحدة — لا مفتاح داخل الوكيل
            </p>
          </div>
          <button
            onClick={() => setShowAddForm(true)}
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-bold text-white"
            style={{
              background:
                "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))",
            }}
          >
            <Plus className="w-4 h-4" /> إضافة مزود
          </button>
        </div>
      </div>

      <div
        className="mx-4 mt-4 p-3 rounded-xl border flex items-start gap-2"
        style={{
          background: "oklch(0.65 0.15 75 / 0.08)",
          borderColor: "oklch(0.65 0.15 75 / 0.3)",
        }}
      >
        <AlertTriangle
          className="w-4 h-4 mt-0.5 shrink-0"
          style={{ color: "oklch(0.65 0.15 75)" }}
        />
        <p className="text-xs" style={{ color: "oklch(0.75 0.12 75)" }}>
          <strong>قاعدة السيادة:</strong> المفتاح يُشفّر على الخادم، والاستدعاء
          يمر عبر HRB AI Gateway، والتكلفة تُسجل بالريال حسب توكن أو طلب أو دقيقة.
        </p>
      </div>

      {showAddForm && (
        <div
          className="mx-4 mt-4 p-4 rounded-2xl border"
          style={{
            background: "oklch(0.13 0.03 255)",
            borderColor: "oklch(0.42 0.22 264 / 0.4)",
          }}
        >
          <h3 className="font-bold text-white mb-3">إضافة مزود جديد</h3>
          <div className="space-y-3">
            <div>
              <label className="text-xs text-gray-400 block mb-1">نوع المزود</label>
              <select
                value={newProvider.provider_type}
                onChange={(event) =>
                  handleProviderTypeChange(event.target.value as ProviderType)
                }
                className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                style={{
                  background: "oklch(0.18 0.03 255)",
                  borderColor: "oklch(0.22 0.04 255)",
                }}
              >
                {(Object.keys(PROVIDER_META) as ProviderType[]).map((key) => (
                  <option key={key} value={key}>
                    {PROVIDER_META[key].label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-xs text-gray-400 block mb-1">الاسم الداخلي *</label>
                <input
                  value={newProvider.name}
                  onChange={(event) =>
                    setNewProvider((provider) => ({
                      ...provider,
                      name: event.target.value,
                    }))
                  }
                  placeholder="مثال: gpt-main"
                  className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                  style={{
                    background: "oklch(0.18 0.03 255)",
                    borderColor: "oklch(0.22 0.04 255)",
                  }}
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">الاسم المعروض</label>
                <input
                  value={newProvider.display_name}
                  onChange={(event) =>
                    setNewProvider((provider) => ({
                      ...provider,
                      display_name: event.target.value,
                    }))
                  }
                  className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                  style={{
                    background: "oklch(0.18 0.03 255)",
                    borderColor: "oklch(0.22 0.04 255)",
                  }}
                />
              </div>
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">النموذج</label>
              {PROVIDER_META[newProvider.provider_type].models.length > 0 ? (
                <select
                  value={newProvider.model_name}
                  onChange={(event) =>
                    setNewProvider((provider) => ({
                      ...provider,
                      model_name: event.target.value,
                    }))
                  }
                  className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                  style={{
                    background: "oklch(0.18 0.03 255)",
                    borderColor: "oklch(0.22 0.04 255)",
                  }}
                >
                  {PROVIDER_META[newProvider.provider_type].models.map((model) => (
                    <option key={model} value={model}>
                      {model}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  value={newProvider.model_name}
                  onChange={(event) =>
                    setNewProvider((provider) => ({
                      ...provider,
                      model_name: event.target.value,
                    }))
                  }
                  placeholder="أدخل اسم النموذج"
                  className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                  style={{
                    background: "oklch(0.18 0.03 255)",
                    borderColor: "oklch(0.22 0.04 255)",
                  }}
                />
              )}
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">API Endpoint</label>
              <input
                value={newProvider.api_endpoint}
                onChange={(event) =>
                  setNewProvider((provider) => ({
                    ...provider,
                    api_endpoint: event.target.value,
                  }))
                }
                placeholder="https://api.example.com/v1"
                className="w-full rounded-lg px-3 py-2 text-sm text-white border font-mono"
                style={{
                  background: "oklch(0.18 0.03 255)",
                  borderColor: "oklch(0.22 0.04 255)",
                }}
              />
            </div>
            {pricingEditor(newProvider, (next) =>
              setNewProvider((provider) => ({ ...provider, ...next })),
            )}
            <div>
              <label className="text-xs text-gray-400 block mb-1">الميزانية الشهرية (ر.س)</label>
              <input
                type="number"
                min={0}
                value={newProvider.monthly_budget_sar}
                onChange={(event) =>
                  setNewProvider((provider) => ({
                    ...provider,
                    monthly_budget_sar: Number(event.target.value),
                  }))
                }
                className="w-full rounded-lg px-3 py-2 text-sm text-white border"
                style={{
                  background: "oklch(0.18 0.03 255)",
                  borderColor: "oklch(0.22 0.04 255)",
                }}
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() =>
                  createMut.mutate({
                    name: newProvider.name,
                    provider_type: newProvider.provider_type,
                    display_name: newProvider.display_name,
                    api_endpoint: newProvider.api_endpoint || undefined,
                    model_name: newProvider.model_name || undefined,
                    max_tokens: newProvider.max_tokens,
                    temperature: newProvider.temperature,
                    pricing_mode: newProvider.pricing_mode,
                    cost_per_1k_tokens: newProvider.cost_per_1k_tokens,
                    cost_per_request_sar: newProvider.cost_per_request_sar,
                    cost_per_minute_sar: newProvider.cost_per_minute_sar,
                    input_cost_per_1m_tokens_sar:
                      newProvider.input_cost_per_1m_tokens_sar,
                    output_cost_per_1m_tokens_sar:
                      newProvider.output_cost_per_1m_tokens_sar,
                    monthly_budget_sar: newProvider.monthly_budget_sar,
                  })
                }
                disabled={!newProvider.name || createMut.isPending}
                className="flex-1 py-2 rounded-xl font-bold text-sm text-white disabled:opacity-50"
                style={{
                  background:
                    "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))",
                }}
              >
                {createMut.isPending ? "جاري الحفظ..." : "حفظ المزود"}
              </button>
              <button
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 rounded-xl text-sm text-gray-400 border"
                style={{ borderColor: "oklch(0.22 0.04 255)" }}
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="p-4 space-y-3">
        {(!providers || providers.length === 0) && (
          <div className="text-center py-12">
            <Brain className="w-12 h-12 mx-auto mb-3 text-gray-600" />
            <p className="text-gray-500 text-sm">لا يوجد مزودون — أضف مزوداً للبدء</p>
            <p className="text-gray-600 text-xs mt-1">
              لا يُستدعى أي API حتى تضيف مزوداً وتفعّله يدوياً
            </p>
          </div>
        )}
        {providers?.map((provider) => {
          const meta =
            PROVIDER_META[provider.provider_type as ProviderType] ||
            PROVIDER_META.custom;
          return (
            <div
              key={provider.id}
              className="rounded-2xl border p-4"
              style={{
                background: "oklch(0.13 0.03 255)",
                borderColor: provider.is_active
                  ? "oklch(0.42 0.22 264 / 0.4)"
                  : "oklch(0.22 0.04 255)",
              }}
            >
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full border font-medium ${meta.color}`}
                  >
                    {meta.label}
                  </span>
                  {provider.is_default && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-500/10 border border-yellow-500/30 text-yellow-400">
                      افتراضي
                    </span>
                  )}
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full border ${
                      provider.is_active
                        ? "bg-green-500/10 border-green-500/30 text-green-400"
                        : "bg-gray-500/10 border-gray-500/30 text-gray-400"
                    }`}
                  >
                    {provider.is_active ? "مفعّل" : "معطّل"}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-full border border-cyan-500/30 text-cyan-300">
                    {pricingLabel(provider.pricing_mode)}
                  </span>
                </div>
                {statusIcon(provider.last_test_status)}
              </div>
              <h3 className="font-bold text-white text-sm">{provider.display_name}</h3>
              <p className="text-xs text-gray-400 mt-0.5">
                {provider.model_name || "لم يُحدد نموذج"}
              </p>
              {provider.last_test_message && (
                <p
                  className="text-xs mt-2 px-2 py-1 rounded-lg"
                  style={{
                    background: "oklch(0.18 0.03 255)",
                    color: "oklch(0.60 0.01 240)",
                  }}
                >
                  {provider.last_test_message}
                </p>
              )}
              <div className="grid grid-cols-3 gap-2 mt-3">
                {[
                  {
                    label: "الطلبات",
                    value: String(provider.total_requests),
                    color: "text-white",
                  },
                  {
                    label: "الميزانية",
                    value: `${provider.monthly_budget_sar} ر.س`,
                    color: "text-yellow-400",
                  },
                  {
                    label: "المنفق",
                    value: `${Number(provider.monthly_spent_sar).toFixed(2)} ر.س`,
                    color: "text-red-400",
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="text-center p-2 rounded-lg"
                    style={{ background: "oklch(0.18 0.03 255)" }}
                  >
                    <p className="text-xs text-gray-400">{stat.label}</p>
                    <p className={`font-bold text-sm ${stat.color}`}>{stat.value}</p>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 mt-3 flex-wrap">
                <button
                  onClick={() => testMut.mutate({ providerId: provider.id })}
                  disabled={testMut.isPending}
                  className="flex-1 min-w-24 py-1.5 rounded-lg text-xs font-medium border flex items-center justify-center gap-1"
                  style={{
                    borderColor: "oklch(0.42 0.22 264 / 0.4)",
                    color: "oklch(0.55 0.20 264)",
                  }}
                >
                  <Activity className="w-3 h-3" /> فحص اتصال حقيقي
                </button>
                <button
                  onClick={() =>
                    setShowKeyInput(showKeyInput === provider.id ? null : provider.id)
                  }
                  className="flex-1 min-w-24 py-1.5 rounded-lg text-xs font-medium border flex items-center justify-center gap-1"
                  style={{
                    borderColor: "oklch(0.65 0.15 75 / 0.3)",
                    color: "oklch(0.65 0.15 75)",
                  }}
                >
                  {showKeyInput === provider.id ? (
                    <EyeOff className="w-3 h-3" />
                  ) : (
                    <Eye className="w-3 h-3" />
                  )}
                  {showKeyInput === provider.id ? "إخفاء" : "تعيين مفتاح"}
                </button>
                <button
                  onClick={() => openPricing(provider)}
                  className="flex-1 min-w-24 py-1.5 rounded-lg text-xs font-medium border flex items-center justify-center gap-1"
                  style={{
                    borderColor: "oklch(0.58 0.16 155 / 0.4)",
                    color: "oklch(0.70 0.16 155)",
                  }}
                >
                  <CircleDollarSign className="w-3 h-3" /> التسعير
                </button>
                {!provider.is_default && (
                  <button
                    onClick={() =>
                      updateMut.mutate({
                        id: provider.id,
                        is_default: true,
                      })
                    }
                    disabled={updateMut.isPending}
                    className="flex-1 min-w-24 py-1.5 rounded-lg text-xs font-medium border"
                    style={{
                      borderColor: "oklch(0.65 0.15 75 / 0.3)",
                      color: "oklch(0.70 0.15 75)",
                    }}
                  >
                    تعيين افتراضي
                  </button>
                )}
                <button
                  onClick={() =>
                    updateMut.mutate({
                      id: provider.id,
                      is_active: !provider.is_active,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border"
                  style={{
                    borderColor: "oklch(0.22 0.04 255)",
                    color: provider.is_active
                      ? "oklch(0.58 0.22 25)"
                      : "oklch(0.55 0.18 145)",
                  }}
                >
                  {provider.is_active ? "تعطيل" : "تفعيل"}
                </button>
                <button
                  onClick={() => {
                    if (confirm("تعطيل المزود؟"))
                      deleteMut.mutate({ id: provider.id });
                  }}
                  className="px-2 py-1.5 rounded-lg border"
                  style={{
                    borderColor: "oklch(0.22 0.04 255)",
                    color: "oklch(0.58 0.22 25)",
                  }}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>

              {showPricingInput === provider.id && (
                <div
                  className="mt-3 p-3 rounded-xl border"
                  style={{
                    background: "oklch(0.09 0.025 255)",
                    borderColor: "oklch(0.58 0.16 155 / 0.3)",
                  }}
                >
                  <p className="text-xs text-emerald-300 mb-2">
                    التكلفة المسجلة تقدير من إعداد HRB، وتُفضّل تكلفة المزود المبلّغ عنها إذا أعادها الموصل.
                  </p>
                  {pricingEditor(pricingDraft, setPricingDraft)}
                  <button
                    onClick={() =>
                      updateMut.mutate({ id: provider.id, ...pricingDraft })
                    }
                    disabled={updateMut.isPending}
                    className="mt-3 px-4 py-2 rounded-lg text-xs font-bold text-white disabled:opacity-50"
                    style={{ background: "oklch(0.42 0.16 155)" }}
                  >
                    حفظ التسعير
                  </button>
                </div>
              )}

              {showKeyInput === provider.id && (
                <div
                  className="mt-3 p-3 rounded-xl border"
                  style={{
                    background: "oklch(0.09 0.025 255)",
                    borderColor: "oklch(0.65 0.15 75 / 0.3)",
                  }}
                >
                  <p className="text-xs text-yellow-400 mb-2">
                    🔐 أدخل المفتاح الكامل؛ سيُشفّر على الخادم ويظهر آخر 4 أحرف فقط
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={apiKey}
                      onChange={(event) => setApiKey(event.target.value)}
                      placeholder="أدخل مفتاح API الكامل"
                      className="flex-1 rounded-lg px-3 py-2 text-sm text-white border font-mono"
                      style={{
                        background: "oklch(0.13 0.03 255)",
                        borderColor: "oklch(0.22 0.04 255)",
                      }}
                    />
                    <button
                      onClick={() =>
                        saveKeyMut.mutate({
                          provider_id: provider.id,
                          api_key: apiKey,
                        })
                      }
                      disabled={apiKey.length < 8 || saveKeyMut.isPending}
                      className="px-3 py-2 rounded-lg text-xs font-bold text-white disabled:opacity-50"
                      style={{ background: "oklch(0.42 0.22 264)" }}
                    >
                      تأكيد
                    </button>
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
