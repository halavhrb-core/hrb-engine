import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Shield, CheckCircle, XCircle, AlertTriangle, ExternalLink, Copy } from "lucide-react";
import { toast } from "sonner";

export default function MicrosoftOAuthPage() {
  const [form, setForm] = useState({
    client_id: '', tenant_azure_id: '',
    redirect_uri: `${window.location.origin}/api/auth/microsoft/callback`,
    scopes: 'openid profile email User.Read',
    allow_personal_accounts: false, allow_org_accounts: true,
  });
  const [showGuide, setShowGuide] = useState(false);

  const { data: config, refetch } = trpc.msOAuth.getConfig.useQuery();
  const { data: status, refetch: refetchStatus } = trpc.msOAuth.status.useQuery();
  const saveMut = trpc.msOAuth.saveConfig.useMutation({
    onSuccess: () => { refetch(); refetchStatus(); toast.success('تم حفظ الإعدادات والتحقق من PostgreSQL'); },
    onError: (e) => toast.error(e.message),
  });
  const toggleMut = trpc.msOAuth.toggleEnabled.useMutation({
    onSuccess: () => { refetch(); refetchStatus(); toast.success('تم تحديث الحالة والتحقق من PostgreSQL'); },
    onError: (e) => toast.error(e.message),
  });

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('تم النسخ');
  };

  return (
    <div className="min-h-screen pb-20" dir="rtl" style={{ background: 'oklch(0.09 0.025 255)' }}>
      <div className="sticky top-0 z-10 px-4 py-4 border-b" style={{ background: 'oklch(0.13 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }}>
        <h1 className="text-lg font-bold text-white flex items-center gap-2">
          <Shield className="w-5 h-5 text-blue-400" />
          تسجيل الدخول عبر Microsoft
        </h1>
        <p className="text-xs mt-0.5 text-gray-400">Microsoft OAuth 2.0 / OIDC — PKCE Flow</p>
      </div>

      {/* حالة الإعداد */}
      <div className="mx-4 mt-4 p-4 rounded-2xl border" style={{ background: 'oklch(0.13 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }}>
        <h3 className="font-bold text-white text-sm mb-3">حالة الإعداد الحالية</h3>
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: 'Client ID', ok: status?.has_client_id },
            { label: 'Tenant ID', ok: status?.has_tenant_id },
            { label: 'Client Secret على الخادم', ok: status?.has_client_secret },
            { label: 'مُهيَّأ', ok: status?.configured },
            { label: 'مُفعَّل', ok: status?.enabled },
            { label: 'جاهز طرفياً', ok: status?.ready },
          ].map(item => (
            <div key={item.label} className="flex items-center gap-2 p-2 rounded-lg" style={{ background: 'oklch(0.18 0.03 255)' }}>
              {item.ok ? <CheckCircle className="w-4 h-4 text-green-400 shrink-0" /> : <XCircle className="w-4 h-4 text-red-400 shrink-0" />}
              <span className="text-xs text-gray-300">{item.label}</span>
            </div>
          ))}
        </div>
        {!!status?.blockers?.length && (
          <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/5 p-2 text-xs text-red-300 font-mono" dir="ltr">
            {status.blockers.join(' · ')}
          </div>
        )}
        {status?.configured && (
          <button onClick={() => toggleMut.mutate({ enabled: !status.enabled })}
            className="mt-3 w-full py-2 rounded-xl text-sm font-bold border"
            style={{ borderColor: status.enabled ? 'oklch(0.58 0.22 25 / 0.4)' : 'oklch(0.55 0.18 145 / 0.4)',
              color: status.enabled ? 'oklch(0.58 0.22 25)' : 'oklch(0.55 0.18 145)' }}>
            {status.enabled ? 'تعطيل تسجيل الدخول عبر Microsoft' : 'تفعيل تسجيل الدخول عبر Microsoft'}
          </button>
        )}
      </div>

      {/* دليل الإعداد */}
      <div className="mx-4 mt-4">
        <button onClick={() => setShowGuide(!showGuide)}
          className="w-full p-3 rounded-xl border text-right flex items-center justify-between"
          style={{ background: 'oklch(0.13 0.03 255)', borderColor: 'oklch(0.42 0.22 264 / 0.3)' }}>
          <span className="text-sm font-medium text-blue-400">دليل إعداد Azure App Registration</span>
          <span className="text-gray-400 text-xs">{showGuide ? '▲' : '▼'}</span>
        </button>
        {showGuide && (
          <div className="mt-2 p-4 rounded-xl border space-y-3" style={{ background: 'oklch(0.13 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }}>
            <div className="space-y-2 text-xs text-gray-300">
              <p className="font-bold text-white">الخطوات في Azure Portal:</p>
              <ol className="space-y-1 list-decimal list-inside">
                <li>اذهب إلى <a href="https://portal.azure.com/#blade/Microsoft_AAD_RegisteredApps/ApplicationsListBlade" target="_blank" rel="noopener" className="text-blue-400 underline">Azure App Registrations</a></li>
                <li>انقر "New registration" وأدخل اسم التطبيق</li>
                <li>اختر نوع الحساب (أفراد / مؤسسة / كلاهما)</li>
                <li>أضف Redirect URI: <code className="bg-black/30 px-1 rounded font-mono text-green-400">{window.location.origin}/api/auth/microsoft/callback</code>
                  <button onClick={() => copyToClipboard(`${window.location.origin}/api/auth/microsoft/callback`)} className="mr-1 text-gray-400 hover:text-white"><Copy className="w-3 h-3 inline" /></button>
                </li>
                <li>انسخ Application (client) ID → ضعه في Client ID</li>
                <li>انسخ Directory (tenant) ID → ضعه في Tenant ID</li>
                <li>في Certificates & secrets: أنشئ Client Secret واحفظه في متغيرات البيئة</li>
                <li>في API permissions: أضف User.Read من Microsoft Graph</li>
              </ol>
            </div>
            <div className="p-2 rounded-lg border border-yellow-500/30 bg-yellow-500/5">
              <p className="text-xs text-yellow-400">⚠️ Client Secret لا يُدخل هنا — يُضاف في إعدادات البيئة (Secrets) فقط</p>
            </div>
          </div>
        )}
      </div>

      {/* نموذج الإعداد */}
      <div className="mx-4 mt-4 p-4 rounded-2xl border" style={{ background: 'oklch(0.13 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }}>
        <h3 className="font-bold text-white text-sm mb-3">إعداد App Registration</h3>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-gray-400 block mb-1">Application (Client) ID *</label>
            <input value={form.client_id} onChange={e => setForm(f => ({ ...f, client_id: e.target.value }))}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              className="w-full rounded-lg px-3 py-2 text-sm text-white border font-mono"
              style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }} />
          </div>
          <div>
            <label className="text-xs text-gray-400 block mb-1">Directory (Tenant) ID *</label>
            <input value={form.tenant_azure_id} onChange={e => setForm(f => ({ ...f, tenant_azure_id: e.target.value }))}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              className="w-full rounded-lg px-3 py-2 text-sm text-white border font-mono"
              style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }} />
          </div>
          <div>
            <label className="text-xs text-gray-400 block mb-1">Redirect URI</label>
            <div className="flex gap-2">
              <input value={form.redirect_uri} readOnly aria-readonly="true"
                className="flex-1 rounded-lg px-3 py-2 text-sm text-white border font-mono"
                style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }} />
              <button onClick={() => copyToClipboard(form.redirect_uri)} className="px-3 py-2 rounded-lg border text-gray-400"
                style={{ borderColor: 'oklch(0.22 0.04 255)' }}><Copy className="w-4 h-4" /></button>
            </div>
          </div>
          <div>
            <label className="text-xs text-gray-400 block mb-1">Scopes</label>
            <input value={form.scopes} onChange={e => setForm(f => ({ ...f, scopes: e.target.value }))}
              className="w-full rounded-lg px-3 py-2 text-sm text-white border font-mono"
              style={{ background: 'oklch(0.18 0.03 255)', borderColor: 'oklch(0.22 0.04 255)' }} />
          </div>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
              <input type="checkbox" checked={false} disabled />
              حسابات شخصية (غير مدعومة في المسار المؤسسي الآمن)
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
              <input type="checkbox" checked={true} disabled />
              حسابات مؤسسية
            </label>
          </div>
          <button onClick={() => saveMut.mutate(form)} disabled={!form.client_id || !form.tenant_azure_id || saveMut.isPending}
            className="w-full py-3 rounded-xl font-bold text-sm text-white disabled:opacity-50"
            style={{ background: 'linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))' }}>
            {saveMut.isPending ? 'جاري الحفظ...' : 'حفظ الإعدادات'}
          </button>
        </div>
      </div>
    </div>
  );
}
