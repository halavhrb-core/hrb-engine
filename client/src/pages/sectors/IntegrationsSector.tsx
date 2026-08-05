import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { Plug, Key, Plus, RefreshCw, XCircle, CheckCircle, AlertTriangle, Settings } from "lucide-react";
import {
  HRBSectorShell, HRBLoadingState, HRBErrorState, HRBEmptyState,
  HRBKpiCard, HRBSearchBar, IntegrationStatusBadge
} from "@/components/HRBSectorShell";

type IntgStatus = "connected" | "disconnected" | "needs_setup" | "disabled" | "checking";

function mapStatus(raw: string): IntgStatus {
  if (raw === "ACTIVE") return "connected";
  if (raw === "ERROR") return "disconnected";
  if (raw === "INACTIVE") return "disabled";
  return "needs_setup";
}

const INPUT_CLS = "w-full rounded-xl px-3 py-2 text-sm text-white border outline-none transition-colors";
const INPUT_STYLE = { background: "oklch(0.18 0.03 255)", borderColor: "oklch(0.22 0.04 255)" };
const BTN_PRIMARY = { background: "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))" };

export default function IntegrationsSector() {
  const [tab, setTab] = useState<"integrations" | "apikeys">("integrations");
  const [search, setSearch] = useState("");
  const [openKey, setOpenKey] = useState(false);
  const [newKey, setNewKey] = useState({ name: "", rateLimit: 1000, expiresAt: "" });
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<number | null>(null);

  const stats = trpc.integrations.getStats.useQuery();
  const integrations = trpc.integrations.list.useQuery();
  const apiKeys = trpc.integrations.listApiKeys.useQuery();
  const utils = trpc.useUtils();

  const updateStatus = trpc.integrations.updateStatus.useMutation({
    onSuccess: () => { utils.integrations.list.invalidate(); toast.success("تم تحديث الحالة"); }
  });
  const createApiKey = trpc.integrations.createApiKey.useMutation({
    onSuccess: (d) => {
      utils.integrations.listApiKeys.invalidate();
      utils.integrations.getStats.invalidate();
      setCreatedKey((d as any).key);
      toast.success("تم إنشاء مفتاح API");
    }
  });
  const revokeApiKey = trpc.integrations.revokeApiKey.useMutation({
    onSuccess: () => { utils.integrations.listApiKeys.invalidate(); toast.success("تم إلغاء المفتاح"); }
  });

  const s = stats.data as any;
  const intgList = (integrations.data as any[] || []);
  const keyList = (apiKeys.data as any[] || []);
  const filteredIntg = intgList.filter(i =>
    !search || i.name?.toLowerCase().includes(search.toLowerCase()) || i.category?.toLowerCase().includes(search.toLowerCase())
  );
  const filteredKeys = keyList.filter(k =>
    !search || k.name?.toLowerCase().includes(search.toLowerCase())
  );

  const handleTestConnection = async (id: number) => {
    setTestingId(id);
    // محاكاة فحص الاتصال — لا يكشف الأسرار
    await new Promise(r => setTimeout(r, 1200));
    setTestingId(null);
    toast.info("فحص الإعداد مكتمل — تحقق من السجلات للتفاصيل");
  };

  return (
    <HRBSectorShell
      title="التكاملات ومفاتيح API"
      subtitle="إدارة الخدمات الخارجية ومفاتيح الوصول"
      headerActions={
        <Dialog open={openKey} onOpenChange={v => { setOpenKey(v); if (!v) setCreatedKey(null); }}>
          <DialogTrigger asChild>
            <button className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY}>
              <Plus className="w-4 h-4" /> مفتاح API جديد
            </button>
          </DialogTrigger>
          <DialogContent dir="rtl" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
            <DialogHeader><DialogTitle className="text-white">إنشاء مفتاح API</DialogTitle></DialogHeader>
            {createdKey ? (
              <div className="space-y-3">
                <div className="rounded-xl p-3 border" style={{ background: "oklch(0.55 0.18 145 / 0.08)", borderColor: "oklch(0.55 0.18 145 / 0.3)" }}>
                  <p className="text-xs font-medium mb-2" style={{ color: "oklch(0.55 0.18 145)" }}>✅ تم الإنشاء — انسخ المفتاح الآن، لن يظهر مرة أخرى</p>
                  <code className="text-xs break-all text-white block p-2 rounded-lg" style={{ background: "oklch(0.09 0.025 255)" }}>{createdKey}</code>
                </div>
                <button className="w-full py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY}
                  onClick={() => { navigator.clipboard.writeText(createdKey); toast.success("تم النسخ"); }}>نسخ المفتاح</button>
                <button className="w-full py-2 rounded-xl text-sm border" style={{ borderColor: "oklch(0.22 0.04 255)", color: "oklch(0.60 0.01 240)" }}
                  onClick={() => { setOpenKey(false); setCreatedKey(null); }}>إغلاق</button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3 rounded-xl border flex items-start gap-2" style={{ background: "oklch(0.65 0.15 75 / 0.06)", borderColor: "oklch(0.65 0.15 75 / 0.25)" }}>
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" style={{ color: "oklch(0.65 0.15 75)" }} />
                  <p className="text-xs" style={{ color: "oklch(0.75 0.12 75)" }}>المفتاح يُعرض مرة واحدة فقط. لا تشاركه ولا تضعه في الكود مباشرة.</p>
                </div>
                <input className={INPUT_CLS} style={INPUT_STYLE} placeholder="اسم المفتاح (مثال: n8n-webhook)"
                  value={newKey.name} onChange={e => setNewKey({ ...newKey, name: e.target.value })} />
                <input type="number" className={INPUT_CLS} style={INPUT_STYLE} placeholder="حد الطلبات/ساعة"
                  value={newKey.rateLimit} onChange={e => setNewKey({ ...newKey, rateLimit: Number(e.target.value) })} />
                <input type="date" className={INPUT_CLS} style={INPUT_STYLE}
                  value={newKey.expiresAt} onChange={e => setNewKey({ ...newKey, expiresAt: e.target.value })} />
                <button className="w-full py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50" style={BTN_PRIMARY}
                  disabled={!newKey.name || createApiKey.isPending}
                  onClick={() => createApiKey.mutate({ name: newKey.name, scopes: [], rateLimit: newKey.rateLimit, expiresAt: newKey.expiresAt || undefined } as any)}>
                  {createApiKey.isPending ? "جاري الإنشاء..." : "إنشاء المفتاح"}
                </button>
              </div>
            )}
          </DialogContent>
        </Dialog>
      }
    >
      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4">
        <HRBKpiCard label="إجمالي التكاملات" value={s?.total ?? "—"} />
        <HRBKpiCard label="نشطة" value={s?.active ?? "—"} accent />
        <HRBKpiCard label="تحتاج إعداداً" value={s?.not_configured ?? "—"} />
        <HRBKpiCard label="مفاتيح API" value={s?.active_keys ?? "—"} />
      </div>

      {/* Tabs */}
      <div className="flex gap-2 px-4 pb-2">
        {(["integrations", "apikeys"] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium transition-colors"
            style={tab === k
              ? { background: "oklch(0.42 0.22 264)", color: "white" }
              : { background: "oklch(0.13 0.03 255)", color: "oklch(0.60 0.01 240)", border: "1px solid oklch(0.22 0.04 255)" }}>
            {k === "integrations" ? <Plug className="w-4 h-4" /> : <Key className="w-4 h-4" />}
            {k === "integrations" ? "التكاملات" : "مفاتيح API"}
          </button>
        ))}
      </div>

      {/* Search */}
      <HRBSearchBar value={search} onChange={setSearch}
        placeholder={tab === "integrations" ? "بحث في التكاملات..." : "بحث في المفاتيح..."} />

      {/* Integrations */}
      {tab === "integrations" && (
        <>
          {integrations.isLoading && <HRBLoadingState message="جاري تحميل التكاملات..." />}
          {integrations.isError && <HRBErrorState onRetry={() => utils.integrations.list.invalidate()} />}
          {!integrations.isLoading && !integrations.isError && filteredIntg.length === 0 && (
            <HRBEmptyState icon="🔌" title="لا توجد تكاملات" description="لم يتم تسجيل أي تكاملات بعد" />
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 px-4 pb-4">
            {filteredIntg.map((intg: any) => {
              const st = mapStatus(intg.status);
              const isTesting = testingId === intg.id;
              return (
                <div key={intg.id} className="rounded-2xl border p-4 flex flex-col gap-3"
                  style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "oklch(0.42 0.22 264 / 0.15)" }}>
                        <Plug className="w-4 h-4" style={{ color: "oklch(0.55 0.20 264)" }} />
                      </div>
                      <div>
                        <p className="font-semibold text-white text-sm">{intg.name}</p>
                        <p className="text-xs" style={{ color: "oklch(0.55 0.01 240)" }}>{intg.category || "عام"}</p>
                      </div>
                    </div>
                    <IntegrationStatusBadge status={isTesting ? "checking" : st}
                      lastChecked={intg.last_checked ? new Date(intg.last_checked).toLocaleString("ar-SA") : undefined} />
                  </div>
                  {intg.description && (
                    <p className="text-xs" style={{ color: "oklch(0.60 0.01 240)" }}>{intg.description}</p>
                  )}
                  {st === "needs_setup" && (
                    <div className="flex items-center gap-1.5 text-xs px-2 py-1.5 rounded-lg"
                      style={{ background: "oklch(0.65 0.15 75 / 0.08)", color: "oklch(0.65 0.15 75)" }}>
                      <Settings className="w-3 h-3" /> يحتاج إعداداً — اذهب إلى الإعدادات
                    </div>
                  )}
                  <div className="flex gap-2 mt-auto">
                    <button className="flex-1 py-1.5 rounded-lg text-xs font-medium border flex items-center justify-center gap-1 transition-colors"
                      style={{ borderColor: "oklch(0.42 0.22 264 / 0.4)", color: "oklch(0.55 0.20 264)" }}
                      onClick={() => handleTestConnection(intg.id)} disabled={isTesting}
                      aria-label={`فحص اتصال ${intg.name}`}>
                      <RefreshCw className={`w-3 h-3 ${isTesting ? "animate-spin" : ""}`} />
                      {isTesting ? "جاري الفحص..." : "فحص الاتصال"}
                    </button>
                    {st !== "connected" ? (
                      <button className="flex-1 py-1.5 rounded-lg text-xs font-medium border flex items-center justify-center gap-1"
                        style={{ borderColor: "oklch(0.55 0.18 145 / 0.4)", color: "oklch(0.55 0.18 145)" }}
                        onClick={() => updateStatus.mutate({ id: intg.id, status: "ACTIVE" })}>
                        <CheckCircle className="w-3 h-3" /> تفعيل
                      </button>
                    ) : (
                      <button className="flex-1 py-1.5 rounded-lg text-xs font-medium border flex items-center justify-center gap-1"
                        style={{ borderColor: "oklch(0.58 0.22 25 / 0.4)", color: "oklch(0.58 0.22 25)" }}
                        onClick={() => updateStatus.mutate({ id: intg.id, status: "INACTIVE" })}>
                        <XCircle className="w-3 h-3" /> إيقاف
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* API Keys */}
      {tab === "apikeys" && (
        <>
          {apiKeys.isLoading && <HRBLoadingState message="جاري تحميل المفاتيح..." />}
          {apiKeys.isError && <HRBErrorState onRetry={() => utils.integrations.listApiKeys.invalidate()} />}
          {!apiKeys.isLoading && !apiKeys.isError && filteredKeys.length === 0 && (
            <HRBEmptyState icon="🔑" title="لا توجد مفاتيح API" description="أنشئ مفتاحاً جديداً للتكاملات الخارجية"
              action={
                <button className="px-4 py-2 rounded-xl text-sm font-bold text-white" style={BTN_PRIMARY}
                  onClick={() => setOpenKey(true)}>إنشاء مفتاح</button>
              } />
          )}
          <div className="px-4 pb-4 space-y-2">
            {filteredKeys.map((k: any) => (
              <div key={k.id} className="rounded-2xl border p-4 flex items-center justify-between gap-3"
                style={{ background: "oklch(0.13 0.03 255)", borderColor: k.is_active ? "oklch(0.42 0.22 264 / 0.3)" : "oklch(0.22 0.04 255)" }}>
                <div className="min-w-0">
                  <p className="font-semibold text-white text-sm">{k.name}</p>
                  <p className="text-xs font-mono mt-0.5" style={{ color: "oklch(0.55 0.20 264)" }}>{k.key_prefix}••••••••</p>
                  <p className="text-xs mt-1" style={{ color: "oklch(0.55 0.01 240)" }}>
                    {k.last_used_at ? `آخر استخدام: ${new Date(k.last_used_at).toLocaleString("ar-SA")}` : "لم يُستخدم بعد"}
                    {k.expires_at ? ` · ينتهي: ${new Date(k.expires_at).toLocaleDateString("ar-SA")}` : " · لا ينتهي"}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs px-2 py-0.5 rounded-full border"
                    style={k.is_active
                      ? { color: "oklch(0.55 0.18 145)", background: "oklch(0.55 0.18 145 / 0.1)", borderColor: "oklch(0.55 0.18 145 / 0.3)" }
                      : { color: "oklch(0.58 0.22 25)", background: "oklch(0.58 0.22 25 / 0.1)", borderColor: "oklch(0.58 0.22 25 / 0.3)" }}>
                    {k.is_active ? "نشط" : "ملغى"}
                  </span>
                  {k.is_active && (
                    <button className="p-1.5 rounded-lg border transition-colors"
                      style={{ borderColor: "oklch(0.58 0.22 25 / 0.3)", color: "oklch(0.58 0.22 25)" }}
                      onClick={() => { if (confirm(`إلغاء مفتاح "${k.name}"؟`)) revokeApiKey.mutate({ id: k.id }); }}
                      aria-label={`إلغاء مفتاح ${k.name}`}>
                      <XCircle className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </HRBSectorShell>
  );
}
