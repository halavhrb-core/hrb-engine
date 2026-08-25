import { useState } from "react";
import { AlertTriangle, CalendarClock, FileCheck2, Loader2, Plus, ShieldCheck } from "lucide-react";
import { trpc } from "@/lib/trpc";

const credentialTypes = [
  "COMMERCIAL_REGISTRATION", "MUNICIPAL_LICENSE", "VAT", "IQAMA", "WORK_PERMIT",
  "DRIVING_LICENSE", "HEALTH_CERTIFICATE", "VEHICLE_REGISTRATION", "INSURANCE", "PROFESSIONAL_PERMIT", "OTHER",
] as const;

type CredentialType = typeof credentialTypes[number];

function errorText(error: unknown) {
  return error && typeof error === "object" && "message" in error ? String((error as { message?: unknown }).message ?? "تعذر إكمال العملية") : "تعذر إكمال العملية";
}

export default function ComplianceCredentialsPage() {
  const utils = trpc.useUtils();
  const alerts = trpc.businessOnboarding.listComplianceAlerts.useQuery(undefined, { retry: 1 });
  const register = trpc.businessOnboarding.registerComplianceCredential.useMutation();
  const [ownerEntityType, setOwnerEntityType] = useState("BUSINESS");
  const [ownerEntityRef, setOwnerEntityRef] = useState("");
  const [credentialType, setCredentialType] = useState<CredentialType>("COMMERCIAL_REGISTRATION");
  const [issuer, setIssuer] = useState("");
  const [reference, setReference] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const submit = async () => {
    setNotice(null);
    if (ownerEntityType.trim().length < 2 || ownerEntityRef.trim().length < 1) {
      setNotice("حدد نوع الكيان ومرجعه الداخلي قبل التسجيل.");
      return;
    }
    try {
      await register.mutateAsync({
        ownerEntityType: ownerEntityType.trim(), ownerEntityRef: ownerEntityRef.trim(), credentialType,
        issuer: issuer.trim() || undefined, reference: reference.trim() || undefined, expiresAt: expiresAt || undefined,
      });
      setReference("");
      setIssuer("");
      setExpiresAt("");
      setNotice("تم تسجيل مرجع الامتثال بحالة PENDING. لا يعني ذلك التحقق أو صلاحية الوثيقة حتى وجود مصدر أو مراجعة معتمدة.");
      await utils.businessOnboarding.listComplianceAlerts.invalidate();
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  return (
    <main className="space-y-6 p-4 md:p-6" dir="rtl">
      <header><p className="text-xs font-semibold text-blue-600">COMPLIANCE CREDENTIAL REGISTRY</p><h1 className="mt-1 text-2xl font-bold text-foreground">سجل الامتثال والانتهاء</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">سجل موحد للتراخيص والمراجع وتواريخ الانتهاء. لا يُخزن الفيديو أو الملف في PostgreSQL، ولا تعد حالة PENDING تحققاً أو قبولاً نظامياً.</p></header>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm"><div className="flex items-center gap-2"><Plus className="h-5 w-5 text-blue-600" /><h2 className="font-bold text-foreground">تسجيل مرجع امتثال</h2></div><div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3"><label className="text-sm">نوع الكيان<input value={ownerEntityType} onChange={(event) => setOwnerEntityType(event.target.value)} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2" /></label><label className="text-sm">مرجع الكيان الداخلي<input value={ownerEntityRef} onChange={(event) => setOwnerEntityRef(event.target.value)} placeholder="business-current أو vehicle-123" className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2" /></label><label className="text-sm">نوع الاعتماد<select value={credentialType} onChange={(event) => setCredentialType(event.target.value as CredentialType)} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2">{credentialTypes.map((type) => <option key={type} value={type}>{type}</option>)}</select></label><label className="text-sm">الجهة المصدرة (اختياري)<input value={issuer} onChange={(event) => setIssuer(event.target.value)} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2" /></label><label className="text-sm">المرجع (يخزن كبصمة فقط)<input value={reference} onChange={(event) => setReference(event.target.value)} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2" /></label><label className="text-sm">تاريخ الانتهاء (اختياري)<input type="date" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-2" /></label></div><button type="button" disabled={register.isPending} onClick={() => void submit()} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{register.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />}تسجيل مرجع للمراجعة</button>{notice && <p className="mt-3 rounded-xl bg-muted/40 p-3 text-sm leading-6 text-foreground">{notice}</p>}</section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm"><div className="flex items-center gap-2"><CalendarClock className="h-5 w-5 text-amber-700" /><h2 className="font-bold text-foreground">تنبيهات الانتهاء</h2></div>{alerts.isLoading ? <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />تحميل السجل</div> : alerts.isError ? <div className="mt-4 flex items-center gap-2 text-sm text-red-700"><AlertTriangle className="h-4 w-4" />{alerts.error.message}</div> : (alerts.data ?? []).length === 0 ? <p className="mt-4 text-sm text-muted-foreground">لا توجد مراجع امتثال قابلة للعرض بعد.</p> : <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[650px] text-right text-sm"><thead className="border-b border-border text-muted-foreground"><tr><th className="p-2">النوع</th><th className="p-2">الكيان</th><th className="p-2">الانتهاء</th><th className="p-2">التنبيه</th></tr></thead><tbody>{(alerts.data ?? []).map((item) => <tr key={String(item.credential_id)} className="border-b border-border/60"><td className="p-2 font-mono text-xs">{String(item.credential_type)}</td><td className="p-2">{String(item.owner_entity_type)} · {String(item.owner_entity_ref)}</td><td className="p-2">{item.expires_at ? new Date(String(item.expires_at)).toLocaleDateString("ar-SA") : "—"}</td><td className="p-2"><span className="rounded-full bg-muted px-2 py-1 text-xs">{String(item.alert_state)}</span></td></tr>)}</tbody></table></div>}</section>

      <section className="rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm leading-6 text-blue-900"><ShieldCheck className="mb-2 h-5 w-5" />تظهر حالات `EXPIRES_90_DAYS` و`EXPIRES_30_DAYS` و`EXPIRED` بناءً على التاريخ المسجل. لا تتحول أي حالة إلى VERIFIED تلقائياً؛ التحقق يحتاج مصدراً أو مراجعة معتمدة ومسار تدقيق.</section>
    </main>
  );
}
