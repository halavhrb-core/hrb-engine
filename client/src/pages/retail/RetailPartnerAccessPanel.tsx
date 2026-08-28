import { useMemo, useState } from "react";
import { Copy, KeyRound, Loader2, RefreshCw, RotateCw, ShieldOff } from "lucide-react";
import { trpc } from "@/lib/trpc";

const scopeOptions = [
  ["retail_closure:tasks:read", "قراءة مهام الإقفال والهندسة المكانية"],
  ["retail_closure:observations:write", "إرسال ملاحظات وأدلة منظمة"],
  ["retail_closure:connector_health:SHAMEL", "إيصال صحة الشامل"],
  ["retail_closure:connector_health:GENERIC_POS", "إيصال صحة POS"],
  ["retail_closure:connector_health:GENERIC_ERP", "إيصال صحة ERP"],
  ["retail_closure:connector_health:ONVIF_NVR", "إيصال صحة NVR/ONVIF"],
  ["retail_closure:connector_health:IOT_SENSOR", "إيصال صحة الحساسات"],
  ["retail_closure:connector_health:SIGNED_EXPORT", "إيصال صحة التصدير الموقّع"],
  ["retail_closure:connector_health:CUSTOM_READONLY", "إيصال صحة موصل قراءة مخصص"],
] as const;

type PartnerScope = (typeof scopeOptions)[number][0];

export default function RetailPartnerAccessPanel() {
  const keys = trpc.retailOperationalControls.closureAutomation.partnerAccess.listKeys.useQuery();
  const issue = trpc.retailOperationalControls.closureAutomation.partnerAccess.issueKey.useMutation();
  const rotate = trpc.retailOperationalControls.closureAutomation.partnerAccess.rotateKey.useMutation();
  const revoke = trpc.retailOperationalControls.closureAutomation.partnerAccess.revokeKey.useMutation();
  const [name, setName] = useState("");
  const [rpm, setRpm] = useState("60");
  const [expiresDays, setExpiresDays] = useState("90");
  const [selected, setSelected] = useState<PartnerScope[]>(["retail_closure:tasks:read", "retail_closure:observations:write"]);
  const [oneTimeKey, setOneTimeKey] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const busy = issue.isPending || rotate.isPending || revoke.isPending;
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const toggle = (scope: PartnerScope) => {
    setSelected(current => current.includes(scope) ? current.filter(item => item !== scope) : [...current, scope]);
  };

  const issueKey = async () => {
    if (!name.trim() || selected.length === 0) return;
    setNotice(""); setOneTimeKey(null);
    try {
      const result = await issue.mutateAsync({
        name: name.trim(), environment: "production", scopes: selected,
        requestsPerMinute: Math.max(1, Math.min(1000, Number(rpm) || 60)),
        expiresInDays: Math.max(1, Math.min(365, Number(expiresDays) || 90)),
      });
      setOneTimeKey(result.rawKey); setName(""); await keys.refetch();
    } catch (error: any) { setNotice(error?.message ?? "تعذر إصدار مفتاح الشريك"); }
  };

  const rotateKey = async (keyId: number) => {
    setNotice(""); setOneTimeKey(null);
    try { const result = await rotate.mutateAsync({ keyId }); setOneTimeKey(result.rawKey); await keys.refetch(); }
    catch (error: any) { setNotice(error?.message ?? "تعذر تدوير المفتاح"); }
  };

  const revokeKey = async (keyId: number) => {
    setNotice("");
    try { await revoke.mutateAsync({ keyId, reason: "إلغاء من لوحة مالك المنشأة" }); await keys.refetch(); }
    catch (error: any) { setNotice(error?.message ?? "تعذر إلغاء المفتاح"); }
  };

  return <section className="rounded-3xl border border-violet-200 bg-violet-50 p-5 md:p-6" dir="rtl">
    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
      <div><div className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-violet-700" /><h2 className="text-xl font-black text-slate-950">وصول الشركات والمطورين</h2></div><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">مفتاح HRB مستقل عن أسرار الشامل وPOS والكاميرات. لا يستطيع الإقفال النهائي أو الدفع أو الكتابة على المصدر. كل طلب يحتاج Grant من المالك وLegal Data Admission ويُسجل بهash للطلب.</p></div>
      <button type="button" onClick={() => void keys.refetch()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-violet-200 bg-white px-3 text-sm font-bold"><RefreshCw className="h-4 w-4" />تحديث</button>
    </div>

    <div className="mt-5 rounded-2xl border border-violet-100 bg-white p-4">
      <div className="grid gap-3 md:grid-cols-3"><input value={name} onChange={event => setName(event.target.value)} placeholder="اسم الشركة أو التكامل" maxLength={128} className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm" /><label className="text-xs font-bold text-slate-600">طلب/دقيقة<input value={rpm} onChange={event => setRpm(event.target.value.replace(/\D/g, ""))} className="mt-1 min-h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label><label className="text-xs font-bold text-slate-600">الصلاحية بالأيام<input value={expiresDays} onChange={event => setExpiresDays(event.target.value.replace(/\D/g, ""))} className="mt-1 min-h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" /></label></div>
      <div className="mt-4 grid gap-2 md:grid-cols-2">{scopeOptions.map(([scope, label]) => <label key={scope} className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-100 p-3 text-sm"><input type="checkbox" checked={selectedSet.has(scope)} onChange={() => toggle(scope)} className="mt-1" /><span><span className="font-bold text-slate-800">{label}</span><span className="mt-1 block font-mono text-[10px] text-slate-500">{scope}</span></span></label>)}</div>
      <button type="button" onClick={() => void issueKey()} disabled={busy || !name.trim() || selected.length === 0} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-700 px-5 text-sm font-bold text-white disabled:opacity-50">{issue.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}إصدار مفتاح شريك</button>
    </div>

    {oneTimeKey ? <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4"><p className="font-black text-emerald-900">المفتاح يظهر الآن مرة واحدة فقط</p><div className="mt-2 flex gap-2"><input readOnly value={oneTimeKey} className="min-h-10 flex-1 rounded-xl border border-emerald-200 bg-white px-3 font-mono text-xs" /><button type="button" onClick={() => void navigator.clipboard.writeText(oneTimeKey)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white"><Copy className="h-4 w-4" />نسخ</button></div></div> : null}

    <div className="mt-5 space-y-2">{keys.isLoading ? <p className="text-sm text-slate-500">جارٍ تحميل مفاتيح الشركاء…</p> : (keys.data ?? []).length === 0 ? <p className="text-sm text-slate-500">لا توجد مفاتيح شريك صادرة من المالك.</p> : (keys.data ?? []).map((key: any) => <div key={key.id} className="flex flex-col gap-3 rounded-2xl border border-violet-100 bg-white p-4 md:flex-row md:items-center md:justify-between"><div><p className="font-black text-slate-900">{key.name} · ••••{key.key_hint}</p><p className="mt-1 text-xs text-slate-500">{key.environment} · {key.status} · {key.requests_per_minute}/دقيقة · ينتهي {new Date(key.expires_at).toLocaleDateString("ar-SA")}</p><p className="mt-1 max-w-3xl break-all font-mono text-[10px] text-slate-500">{Array.isArray(key.allowed_scopes) ? key.allowed_scopes.join(" · ") : ""}</p></div><div className="flex gap-2"><button type="button" disabled={busy || key.status !== "ACTIVE"} onClick={() => void rotateKey(Number(key.id))} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-bold disabled:opacity-40"><RotateCw className="h-4 w-4" />Rotate</button><button type="button" disabled={busy || key.status !== "ACTIVE"} onClick={() => void revokeKey(Number(key.id))} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-red-200 px-3 text-sm font-bold text-red-700 disabled:opacity-40"><ShieldOff className="h-4 w-4" />إلغاء</button></div></div>)}</div>
    {notice ? <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{notice}</p> : null}
  </section>;
}