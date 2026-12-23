import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Shield, CheckCircle, XCircle, Copy } from "lucide-react";
import { toast } from "sonner";

export default function MicrosoftOAuthPage() {
  const [form, setForm] = useState({
    client_id: "",
    tenant_azure_id: "",
    redirect_uri: `${window.location.origin}/api/auth/microsoft/callback`,
    scopes: "openid profile email User.Read",
    allow_personal_accounts: true,
    allow_org_accounts: true,
  });
  const [showGuide, setShowGuide] = useState(false);
  const { data: config, refetch } = trpc.msOAuth.getConfig.useQuery();
  const { data: status, refetch: refetchStatus } = trpc.msOAuth.status.useQuery();
  const saveMut = trpc.msOAuth.saveConfig.useMutation({
    onSuccess: () => { void refetch(); void refetchStatus(); toast.success("تم حفظ إعداد Microsoft"); },
    onError: error => toast.error(error.message),
  });
  const toggleMut = trpc.msOAuth.toggleEnabled.useMutation({
    onSuccess: () => { void refetch(); void refetchStatus(); toast.success("تم تحديث حالة Microsoft"); },
    onError: error => toast.error(error.message),
  });
  const accountMut = trpc.msOAuth.setAccountTypes.useMutation({
    onSuccess: () => { void refetch(); void refetchStatus(); toast.success("تم حفظ أنواع حسابات Microsoft"); },
    onError: error => toast.error(error.message),
  });
  const verifyCredentialMut = trpc.msOAuth.verifyCredential.useMutation({
    onSuccess: result => {
      void refetchStatus();
      if (result.credentialValid) toast.success("تم التحقق من اعتماد Microsoft بنجاح");
      else toast.error(result.message);
    },
    onError: error => toast.error(error.message),
  });

  useEffect(() => {
    if (!config) return;
    setForm(previous => ({
      ...previous,
      tenant_azure_id: config.tenant_azure_id,
      redirect_uri: config.redirect_uri,
      scopes: config.scopes,
      allow_personal_accounts: config.allow_personal_accounts,
      allow_org_accounts: config.allow_org_accounts,
    }));
  }, [config]);

  const copy = (text: string) => { void navigator.clipboard.writeText(text); toast.success("تم النسخ"); };
  const saveAccountTypes = (next: { allow_personal_accounts: boolean; allow_org_accounts: boolean }) => {
    if (!next.allow_personal_accounts && !next.allow_org_accounts) return toast.error("فعّل نوع حساب واحد على الأقل");
    setForm(previous => ({ ...previous, ...next }));
    if (status?.configured) accountMut.mutate(next);
  };

  return (
    <div className="min-h-screen bg-slate-950 pb-20 text-white" dir="rtl">
      <div className="sticky top-0 z-10 border-b border-slate-800 bg-slate-900 px-4 py-4">
        <h1 className="flex items-center gap-2 text-lg font-bold"><Shield className="h-5 w-5 text-blue-400" />تسجيل الدخول عبر Microsoft</h1>
        <p className="mt-1 text-xs text-slate-400">OAuth 2.0 / OIDC + PKCE — المسار الرسمي لـ HRB</p>
      </div>

      <section className="m-4 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <h2 className="mb-3 text-sm font-bold">الحالة الفعلية</h2>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["Client ID", status?.has_client_id], ["Tenant ID", status?.has_tenant_id],
            ["Client Secret", status?.has_client_secret], ["مهيأ", status?.configured],
            ["مفعّل", status?.enabled], ["اكتمل الإعداد", status?.ready],
          ].map(([label, ok]) => (
            <div key={String(label)} className="flex items-center gap-2 rounded-lg bg-slate-800 p-2 text-xs text-slate-300">
              {ok ? <CheckCircle className="h-4 w-4 text-green-400" /> : <XCircle className="h-4 w-4 text-red-400" />}{label}
            </div>
          ))}
        </div>
        <div className="mt-3 text-xs text-slate-400">
          Authority: <code className="text-blue-300">{status?.authority ?? "—"}</code> · Owner links: {status?.owner_link_allowlist_count ?? 0}
        </div>
        {!!status?.blockers?.length && <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/5 p-2 text-xs text-red-300" dir="ltr">{status.blockers.join(" · ")}</div>}
        {status?.configured && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => verifyCredentialMut.mutate()}
              disabled={verifyCredentialMut.isPending}
              className="rounded-xl border border-emerald-500/40 px-3 py-2 text-sm font-bold text-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {verifyCredentialMut.isPending ? "جارٍ فحص الاعتماد..." : "فحص الاعتماد المحفوظ"}
            </button>
            <button type="button" onClick={() => toggleMut.mutate({ enabled: !status.enabled })} className="rounded-xl border border-blue-500/40 px-3 py-2 text-sm font-bold text-blue-300">
              {status.enabled ? "تعطيل Microsoft" : "تفعيل Microsoft"}
            </button>
          </div>
        )}
        {verifyCredentialMut.data && (
          <div className={`mt-3 rounded-lg border p-3 text-xs leading-5 ${verifyCredentialMut.data.credentialValid ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-300" : "border-amber-500/30 bg-amber-500/5 text-amber-200"}`}>
            <p className="font-bold">{verifyCredentialMut.data.credentialValid ? "الاعتماد صالح" : "لم يجتز الاعتماد الفحص"}</p>
            <p className="mt-1">{verifyCredentialMut.data.message}</p>
            {!verifyCredentialMut.data.credentialValid && <p className="mt-1 text-slate-300">{verifyCredentialMut.data.remediation}</p>}
          </div>
        )}
      </section>

      <section className="m-4 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <h2 className="mb-3 text-sm font-bold">الحسابات المسموح بها</h2>
        <div className="space-y-2 text-sm text-slate-300">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.allow_personal_accounts} onChange={event => saveAccountTypes({ allow_personal_accounts: event.target.checked, allow_org_accounts: form.allow_org_accounts })} />
            حسابات Microsoft الشخصية
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={form.allow_org_accounts} onChange={event => saveAccountTypes({ allow_personal_accounts: form.allow_personal_accounts, allow_org_accounts: event.target.checked })} />
            حسابات Microsoft 365 / Entra المؤسسية
          </label>
          <p className="text-xs leading-5 text-slate-500">يثبت فحص الاعتماد صلاحية إعدادات التطبيق فقط. يتطلب الدخول حسابًا مسموحًا به وجلسة يقبلها الخادم. تطابق البريد وحده لا يمنح صلاحيات المالك.</p>
        </div>
      </section>

      <section className="m-4 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <button className="w-full text-right text-sm font-medium text-blue-400" onClick={() => setShowGuide(value => !value)}>دليل Azure App Registration {showGuide ? "▲" : "▼"}</button>
        {showGuide && <ol className="mt-3 list-decimal space-y-1 pr-5 text-xs leading-6 text-slate-300">
          <li>Supported account types: Accounts in any organizational directory and personal Microsoft accounts.</li>
          <li>Web Redirect URI: <code className="text-green-400">{form.redirect_uri}</code> <button onClick={() => copy(form.redirect_uri)}><Copy className="inline h-3 w-3" /></button></li>
          <li>API permission: Microsoft Graph User.Read.</li>
          <li>Client Secret يبقى في Runtime فقط ولا يُحفظ في GitHub أو PostgreSQL.</li>
        </ol>}
      </section>

      <section className="m-4 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <h2 className="mb-3 text-sm font-bold">App Registration</h2>
        <div className="space-y-3">
          <input value={form.client_id} onChange={event => setForm(value => ({ ...value, client_id: event.target.value }))} placeholder="Application (Client) ID" className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm" />
          <input value={form.tenant_azure_id} onChange={event => setForm(value => ({ ...value, tenant_azure_id: event.target.value }))} placeholder="Directory (Tenant) ID" className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm" />
          <div className="flex gap-2"><input value={form.redirect_uri} readOnly className="flex-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm" /><button onClick={() => copy(form.redirect_uri)} className="rounded-lg border border-slate-700 px-3"><Copy className="h-4 w-4" /></button></div>
          <input value={form.scopes} onChange={event => setForm(value => ({ ...value, scopes: event.target.value }))} className="w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm" />
          <button onClick={() => saveMut.mutate(form)} disabled={!form.client_id || !form.tenant_azure_id || saveMut.isPending} className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold disabled:opacity-50">{saveMut.isPending ? "جاري الحفظ..." : "حفظ الإعدادات"}</button>
        </div>
      </section>
    </div>
  );
}
