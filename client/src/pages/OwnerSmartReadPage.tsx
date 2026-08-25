import { useMemo, useState } from "react";
import { CheckCircle2, Copy, Eye, KeyRound, Link2, LockKeyhole, RefreshCw, ShieldAlert } from "lucide-react";
import { trpc } from "@/lib/trpc";

const domains = [
  { value: "INVENTORY", label: "المخزون" },
  { value: "ACCOUNTING", label: "المحاسبة" },
  { value: "ADMINISTRATION", label: "الإدارة" },
] as const;
const sourceMethods = ["API", "READ_ONLY_DB", "CSV", "EXCEL", "SFTP", "LOCAL_AGENT", "POS", "ACCOUNTING", "BACKUP"] as const;

export default function OwnerSmartReadPage() {
  const [label, setLabel] = useState("");
  const [method, setMethod] = useState<(typeof sourceMethods)[number]>("CSV");
  const [selectedDomains, setSelectedDomains] = useState<Array<(typeof domains)[number]["value"]>>(["INVENTORY"]);
  const [receipt, setReceipt] = useState<{ shortCode: string; oneTimeToken: string; expiresInMinutes: number } | null>(null);
  const mirrors = trpc.businessOnboarding.listSourceMirrors.useQuery(undefined, { retry: 1 });
  const handoffs = trpc.ownerSmartRead.list.useQuery(undefined, { retry: 1 });
  const register = trpc.businessOnboarding.registerSourceMirror.useMutation();
  const issue = trpc.ownerSmartRead.issue.useMutation();
  const revoke = trpc.ownerSmartRead.revoke.useMutation({ onSuccess: () => void handoffs.refetch() });
  const busy = register.isPending || issue.isPending;
  const canStart = label.trim().length >= 2 && selectedDomains.length > 0 && !busy;
  const modeText = useMemo(() => method === "CSV" || method === "EXCEL" || method === "BACKUP" ? "سيطلب النظام لاحقاً ملفاً من المالك داخل مساحة المستأجر الخاصة." : "سيبقى الربط في وضع القراءة فقط حتى يتم اعتماد موصل رسمي." , [method]);

  const toggle = (value: (typeof domains)[number]["value"]) => setSelectedDomains((current) => current.includes(value) ? current.filter((entry) => entry !== value) : [...current, value]);
  const start = async () => {
    if (!canStart) return;
    setReceipt(null);
    const mirror = await register.mutateAsync({ sourceLabel: label.trim(), sourceMethod: method });
    const handoff = await issue.mutateAsync({ connectionId: mirror.connectionId, domains: selectedDomains, expiresInMinutes: 15 });
    setReceipt(handoff);
    await Promise.all([mirrors.refetch(), handoffs.refetch()]);
  };

  return <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-6" dir="rtl">
    <header className="rounded-3xl bg-slate-950 p-6 text-white shadow-sm md:p-8"><p className="text-xs font-bold text-blue-200">طبقة قراءة المالك</p><h1 className="mt-2 text-2xl font-black md:text-3xl">اربط بيانات منشأتك دون منح كلمة مرور</h1><p className="mt-3 max-w-3xl text-sm leading-7 text-slate-200">الرمز يمنح تصريحاً مؤقتاً ومحدداً لمصدر واحد وبوضع القراءة فقط. لا يمنح تحكماً بجهازك ولا كتابة عكسية ولا سحباً عاماً للبيانات.</p></header>

    <section className="grid gap-5 lg:grid-cols-[1.25fr_.75fr]"><div className="rounded-2xl border border-border bg-card p-5 shadow-sm"><div className="flex items-start gap-3"><Link2 className="mt-0.5 h-6 w-6 text-blue-600"/><div><h2 className="font-bold text-foreground">إنشاء تصريح ربط مالك</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">اختر المصدر وما تريد قراءته. لا تضع كلمة المرور أو رمز المصادقة أو أي سر في هذه الصفحة.</p></div></div>
      <label className="mt-5 block text-sm font-bold text-foreground">اسم النظام أو المصدر<input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={128} placeholder="مثال: نظام المخزون الحالي" className="mt-2 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"/></label>
      <label className="mt-4 block text-sm font-bold text-foreground">طريقة القراءة<select value={method} onChange={(event) => setMethod(event.target.value as typeof method)} className="mt-2 min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm">{sourceMethods.map((entry) => <option key={entry} value={entry}>{entry}</option>)}</select></label>
      <p className="mt-2 rounded-xl bg-muted/50 p-3 text-sm leading-6 text-muted-foreground">{modeText}</p>
      <fieldset className="mt-5"><legend className="text-sm font-bold text-foreground">النطاق المقروء</legend><div className="mt-2 flex flex-wrap gap-2">{domains.map((domain) => <button key={domain.value} type="button" onClick={() => toggle(domain.value)} className={`min-h-11 rounded-xl border px-4 text-sm font-bold ${selectedDomains.includes(domain.value) ? "border-blue-600 bg-blue-50 text-blue-800" : "border-border text-muted-foreground"}`}>{domain.label}</button>)}</div></fieldset>
      {register.error || issue.error ? <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">لم يُنشأ أي اتصال أو سحب. تحقق من بوابة القبول والصلاحيات ثم أعد المحاولة.</p> : null}
      <button type="button" disabled={!canStart} onClick={() => void start()} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-2 text-sm font-bold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"><KeyRound className="h-4 w-4"/>إنشاء رمز قراءة مؤقت</button>
    </div>
    <aside className="space-y-4"><section className="rounded-2xl border border-amber-200 bg-amber-50 p-5"><ShieldAlert className="h-6 w-6 text-amber-700"/><h2 className="mt-3 font-bold text-amber-950">حدود ثابتة</h2><ul className="mt-2 space-y-2 text-sm leading-6 text-amber-900"><li>قراءة فقط؛ `Write-back=OFF`.</li><li>لا سطح تحكم عن بعد أو shell أو تصفح جهاز.</li><li>المحاسبة لا تنشئ قيوداً أو مدفوعات من هذا التصريح.</li><li>غياب الموصل الرسمي يعني حالة «غير مهيأ» لا نجاحاً مصطنعاً.</li></ul></section><section className="rounded-2xl border border-border bg-card p-5"><div className="flex items-center gap-2"><RefreshCw className="h-4 w-4 text-slate-500"/><h2 className="font-bold text-foreground">حالة المصادر</h2></div><p className="mt-2 text-sm text-muted-foreground">{mirrors.isLoading ? "جارٍ التحقق…" : `${mirrors.data?.length ?? 0} مصدر مسجل`}</p></section></aside></section>

    {receipt ? <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5"><div className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 h-6 w-6 text-emerald-700"/><div><h2 className="font-bold text-emerald-950">تم إنشاء التصريح — اعرضه مرة واحدة فقط</h2><p className="mt-1 text-sm text-emerald-900">مدة الرمز {receipt.expiresInMinutes} دقيقة، ومقيد بالمصدر والنطاق الذي اخترته.</p></div></div><div className="mt-4 grid gap-3 md:grid-cols-2"><code className="rounded-xl bg-white p-3 text-sm text-slate-900">الرمز القصير: {receipt.shortCode}</code><code className="break-all rounded-xl bg-white p-3 text-xs text-slate-900">رمز التصريح: {receipt.oneTimeToken}</code></div><button type="button" onClick={() => void navigator.clipboard?.writeText(receipt.oneTimeToken)} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-emerald-300 px-3 text-sm font-bold text-emerald-900"><Copy className="h-4 w-4"/>نسخ الرمز</button></section> : null}

    <section className="rounded-2xl border border-border bg-card p-5"><div className="flex items-center gap-2"><Eye className="h-5 w-5 text-slate-700"/><h2 className="font-bold text-foreground">تصاريح المصدر</h2></div>{handoffs.isLoading ? <p className="mt-3 text-sm text-muted-foreground">جارٍ التحميل…</p> : (handoffs.data?.length ?? 0) === 0 ? <p className="mt-3 text-sm text-muted-foreground">لا توجد تصاريح بعد.</p> : <div className="mt-4 space-y-3">{handoffs.data?.map((handoff: any) => <div key={handoff.handoff_id} className="flex flex-col gap-2 rounded-xl border border-border p-3 md:flex-row md:items-center md:justify-between"><div><p className="font-bold text-foreground">{handoff.source_label}</p><p className="mt-1 text-xs text-muted-foreground">{handoff.status} · {handoff.source_method}</p></div>{handoff.status === "ACTIVE" ? <button type="button" onClick={() => revoke.mutate({ handoffId: handoff.handoff_id })} className="min-h-10 rounded-lg border border-red-200 px-3 text-sm font-bold text-red-700">إلغاء التصريح</button> : null}</div>)}</div>}</section>
  </main>;
}
