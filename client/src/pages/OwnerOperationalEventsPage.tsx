import { useMemo, useState } from "react";
import { Activity, Camera, CircleAlert, Cpu, Link2, Radio, ReceiptText, ShieldCheck } from "lucide-react";
import { trpc } from "@/lib/trpc";

const sourceKinds = [
  { value: "POS", label: "كاشير / نقطة بيع", icon: ReceiptText, hint: "إيصالات ومراجع تشغيلية فقط" },
  { value: "CAMERA", label: "كاميرا خارجية", icon: Camera, hint: "حدث وصفي فقط؛ لا صورة ولا فيديو ولا لوحة" },
  { value: "SENSOR", label: "حساس أو جهاز قياس", icon: Activity, hint: "قراءة جهاز وطابع زمني فقط" },
  { value: "ERP", label: "نظام إدارة / محاسبة", icon: Cpu, hint: "قراءة مرجعية بلا كتابة عكسية" },
] as const;

export default function OwnerOperationalEventsPage() {
  const [connectionId, setConnectionId] = useState("");
  const [sourceKind, setSourceKind] = useState<(typeof sourceKinds)[number]["value"]>("POS");
  const [displayName, setDisplayName] = useState("");
  const mirrors = trpc.businessOnboarding.listSourceMirrors.useQuery(undefined, { retry: 1 });
  const profiles = trpc.operationalEvents.listProfiles.useQuery(undefined, { retry: 1 });
  const correlations = trpc.operationalEvents.listCorrelations.useQuery(undefined, { retry: 1 });
  const createProfile = trpc.operationalEvents.createProfile.useMutation({ onSuccess: () => profiles.refetch() });
  const activateProfile = trpc.operationalEvents.activateProfile.useMutation({ onSuccess: () => profiles.refetch() });
  const availableMirrors = useMemo(() => (mirrors.data ?? []).filter((m: any) => m.access_mode === "READ_ONLY" && !m.write_back_enabled && !m.disabled_at), [mirrors.data]);

  const submit = () => {
    if (!connectionId || !displayName.trim()) return;
    createProfile.mutate({ connectionId, sourceKind, displayName: displayName.trim(), domains: ["INVENTORY", "ACCOUNTING", "ADMINISTRATION"], retentionDays: 30 });
  };

  return <main className="mx-auto max-w-5xl space-y-6 p-4 md:p-6" dir="rtl">
    <header className="space-y-2">
      <p className="text-xs font-semibold text-blue-600">ربط تشغيلي مقيد بالمستأجر</p>
      <h1 className="text-2xl font-bold text-foreground">أحداث الكاشير والكاميرات والحساسات</h1>
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">هذه الطبقة تربط مصدر منشأتك المعتمد بقراءة أحداث تشغيلية فقط. لا تطلب كلمة مرور، ولا تدخل جهازاً، ولا تحفظ صوراً أو فيديوهات أو لوحات مركبات، ولا تنشئ فاتورة أو سداداً تلقائياً.</p>
    </header>

    <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      <div className="flex items-start gap-3"><CircleAlert className="mt-0.5 h-5 w-5 shrink-0" /><div><strong>مراجعة بشرية إلزامية:</strong> إذا وصل حدث مركبة أو حساس في نافذة زمنية قريبة من فاتورة أو إيصال موجود، ينشئ النظام اقتراح مطابقة فقط بحالة «بانتظار المراجعة». لا ينشئ فاتورة ولا يعدل رصيداً ولا يسدد أي طرف.</div></div>
    </section>

    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-start gap-3"><Link2 className="mt-0.5 h-6 w-6 text-blue-600" /><div><h2 className="font-bold">أضف مصدر قراءة موثّق</h2><p className="mt-1 text-sm text-muted-foreground">ابدأ بمرآة مصدر قمت بتسجيلها في «ربط بيانات المالك». ظهور المصدر هنا لا يعني أن الموصل الخارجي يعمل؛ تظل حالته معلنة بصدق حتى يهيأ الموصل الرسمي.</p></div></div>
      {mirrors.isLoading ? <p className="mt-4 text-sm text-muted-foreground">جارٍ التحقق من المصادر…</p> : availableMirrors.length === 0 ? <p className="mt-4 rounded-xl bg-muted p-3 text-sm text-muted-foreground">لا يوجد مصدر قراءة موثّق بعد. أنشئ مرآة مصدر أولاً؛ لن تقبل هذه الصفحة أي اعتماد أو كلمة مرور.</p> : <div className="mt-4 grid gap-3 md:grid-cols-2">
        <select value={connectionId} onChange={(e) => setConnectionId(e.target.value)} className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm"><option value="">اختر مرآة مصدر قراءة فقط</option>{availableMirrors.map((m: any) => <option key={m.connection_id} value={m.connection_id}>{m.source_label} — {m.source_method}</option>)}</select>
        <select value={sourceKind} onChange={(e) => setSourceKind(e.target.value as any)} className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm">{sourceKinds.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}</select>
        <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={160} placeholder="اسم واضح للمصدر داخل منشأتك" className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm md:col-span-2" />
        <button type="button" disabled={!connectionId || !displayName.trim() || createProfile.isPending} onClick={submit} className="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50 md:col-span-2">طلب تفعيل مصدر القراءة</button>
      </div>}
      {createProfile.isError ? <p className="mt-3 text-sm text-red-700">تعذر إنشاء الطلب. لم يتم إرسال اعتماد أو حفظ وسائط.</p> : null}
    </section>

    <section className="grid gap-4 md:grid-cols-2">
      {sourceKinds.map((kind) => { const Icon = kind.icon; return <article key={kind.value} className="rounded-2xl border border-border bg-card p-4"><div className="flex gap-3"><Icon className="h-5 w-5 text-blue-600" /><div><h3 className="font-bold">{kind.label}</h3><p className="mt-1 text-sm text-muted-foreground">{kind.hint}</p></div></div></article>; })}
    </section>

    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-start gap-3"><Radio className="mt-0.5 h-6 w-6 text-blue-600" /><div><h2 className="font-bold">المصادر المسجلة</h2><p className="mt-1 text-sm text-muted-foreground">التفعيل هنا يوثّق موافقة المالك على نطاق القراءة؛ لا يتجاوز إعداد الموصل الرسمي ولا يحوّل المصدر إلى كتابة.</p></div></div>
      <div className="mt-4 space-y-3">{(profiles.data ?? []).map((profile: any) => <div key={profile.profile_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"><div><p className="font-semibold">{profile.display_name}</p><p className="text-xs text-muted-foreground">{profile.source_kind} · {profile.state} · احتفاظ {profile.retention_days} يوماً</p></div>{profile.state === "PENDING_APPROVAL" ? <button type="button" onClick={() => activateProfile.mutate({ profileId: profile.profile_id })} disabled={activateProfile.isPending} className="min-h-10 rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-bold text-blue-800">تأكيد موافقة المالك</button> : <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">{profile.state}</span>}</div>)}{!profiles.isLoading && (profiles.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">لم تسجل مصادر تشغيلية بعد.</p> : null}</div>
    </section>

    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-6 w-6 text-emerald-700" /><div><h2 className="font-bold">مطابقات تحتاج مراجعة</h2><p className="mt-1 text-sm text-muted-foreground">لا يظهر هنا إلا دليل وصفي مختزل. لا وسائط مراقبة ولا كشف أشخاص ولا فاتورة أو سداد تلقائي.</p></div></div><div className="mt-4 space-y-2">{(correlations.data ?? []).map((entry: any) => <div key={entry.correlation_id} className="rounded-xl bg-muted/50 p-3 text-sm"><strong>{entry.correlation_state}</strong> · {entry.document_type} · {entry.reason_code}</div>)}{!correlations.isLoading && (correlations.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">لا توجد مطابقات للمراجعة.</p> : null}</div></section>
  </main>;
}
