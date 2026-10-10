import { Link } from "react-router-dom";
import { useMemo, useState } from "react";
import { CircleAlert, FileCheck2, LockKeyhole, PlugZap, Power, Printer, ScanLine, ShieldCheck, Smartphone, Wifi } from "lucide-react";
import { trpc } from "@/lib/trpc";

const providerOptions = [
  { key: "SHAMEL", label: "النظام المحاسبي الشامل", kinds: ["ERP"] },
  { key: "GENERIC_ERP", label: "نظام محاسبي آخر", kinds: ["ERP"] },
  { key: "GENERIC_POS", label: "نقطة بيع أو كاشير", kinds: ["POS"] },
  { key: "ONVIF_NVR", label: "كاميرات أو مسجل شبكي", kinds: ["CAMERA"] },
  { key: "IOT_SENSOR", label: "حساسات أو موازين", kinds: ["SENSOR"] },
  { key: "SIGNED_EXPORT", label: "ملف بيانات موقّع", kinds: ["ERP", "POS", "LOCAL_AGENT", "SIGNED_BATCH"] },
  { key: "CUSTOM_READONLY", label: "برنامج آخر للقراءة فقط", kinds: ["ERP", "POS", "CAMERA", "SENSOR", "LOCAL_AGENT", "SIGNED_BATCH"] },
] as const;

type ProviderKey = (typeof providerOptions)[number]["key"];

function sourceKindLabel(value: string): string {
  const labels: Record<string, string> = {
    ERP: "نظام محاسبي وإداري",
    POS: "نقطة بيع",
    CAMERA: "كاميرا أو مسجل",
    SENSOR: "حساس أو ميزان",
    LOCAL_AGENT: "مصدر محلي",
    SIGNED_BATCH: "دفعة بيانات موقعة",
  };
  return labels[value] ?? "مصدر بيانات";
}

function adapterModeLabel(value: string): string {
  const labels: Record<string, string> = {
    READ_ONLY_API: "قراءة فقط",
    SIGNED_EXPORT: "ملف بيانات موقّع",
  };
  return labels[value] ?? "ربط مقيد";
}

function contractStateLabel(value: string): string {
  const labels: Record<string, string> = {
    PENDING_APPROVAL: "قيد الاعتماد",
    READY_FOR_TEST: "جاهز للاختبار",
    APPROVED_READ_ONLY: "قراءة فقط معتمدة",
    ACTIVE: "مفعلة",
    DISABLED: "موقفة",
    REVOKED: "ملغاة",
  };
  return labels[value] ?? "قيد المراجعة";
}

function providerKeyLabel(value: string): string {
  return providerOptions.find(option => option.key === value)?.label ?? "خدمة ربط اختيارية";
}

export default function OwnerConnectorCatalogPage() {
  const catalog = trpc.integrations.connectionCenter.useQuery(undefined, { retry: 1 });
  const profiles = trpc.operationalEvents.listProfiles.useQuery(undefined, { retry: 1 });
  const contracts = trpc.retailConnectorContracts.list.useQuery(undefined, { retry: 1 });
  const create = trpc.retailConnectorContracts.create.useMutation({ onSuccess: () => void contracts.refetch() });
  const revoke = trpc.retailConnectorContracts.revoke.useMutation({ onSuccess: () => void contracts.refetch() });
  const [providerKey, setProviderKey] = useState<ProviderKey>("GENERIC_ERP");
  const [providerLabel, setProviderLabel] = useState(""); const [profileId, setProfileId] = useState("");
  const selected = providerOptions.find(option => option.key === providerKey)!;
  const eligibleProfiles = useMemo(() => (profiles.data ?? []).filter((profile: any) => profile.state === "PENDING_APPROVAL" && (selected.kinds as readonly string[]).includes(profile.source_kind)), [profiles.data, selected]);
  const optionalRetail = (catalog.data?.catalog ?? []).filter((entry: any) => entry.sector === "RETAIL");

  const register = async () => {
    if (!profileId || !providerLabel.trim()) return;
    await create.mutateAsync({ profileId, providerKey, providerLabel: providerLabel.trim(), adapterMode: providerKey === "SIGNED_EXPORT" ? "SIGNED_EXPORT" : "READ_ONLY_API" });
    setProfileId(""); setProviderLabel("");
  };

  if (catalog.isLoading || profiles.isLoading || contracts.isLoading) return <main className="mx-auto max-w-6xl p-6" dir="rtl"><p className="text-sm text-muted-foreground">جارٍ تحميل خدمات الربط الخاصة بالمؤسسة…</p></main>;
  if (catalog.isError || profiles.isError || contracts.isError) return <main className="mx-auto max-w-4xl p-6" dir="rtl"><div className="rounded-2xl border border-red-100 bg-red-50 p-5 text-sm text-red-800">لا يمكن عرض أو تغيير إعدادات الربط دون تحقق هوية مالك المؤسسة. لم تُفعّل أي خدمة.</div></main>;

  return <main className="mx-auto max-w-6xl space-y-6 p-4 md:p-6" dir="rtl">
    <header className="rounded-3xl bg-slate-950 p-6 text-white md:p-8"><p className="text-xs font-bold text-blue-200">خدمات اختيارية لكل منشأة</p><h1 className="mt-2 text-2xl font-black md:text-3xl">موصلات المؤسسة</h1><p className="mt-3 max-w-4xl text-sm leading-7 text-slate-200">هذه مساحة مالك المؤسسة وليست إدارة المنصة. اختر فقط ما تحتاجه منشأتك؛ لا تُفرض كاميرات أو كاشير أو برنامج محاسبي أو تطبيق محدد، ولا تظهر كلمة مرور أو مفتاح أو فيديو داخل الشاشة.</p></header>

    <section className="rounded-3xl border border-blue-200 bg-blue-50 p-5 md:p-6">
      <div className="flex items-start gap-3"><Smartphone className="mt-0.5 h-7 w-7 text-blue-700"/><div><p className="text-xs font-bold text-blue-700">إعداد ذاتي لمالك المؤسسة فقط</p><h2 className="mt-1 text-xl font-black text-slate-950">استمرارية نقطة البيع عند تعطل الكمبيوتر</h2><p className="mt-2 max-w-4xl text-sm leading-7 text-slate-700">هذه الإرشادات عامة لكل مؤسسة ولا تفترض نوع كاميرا أو قارئ أو طابعة. لا تحفظ المنصة اسم الطابعة أو عنوان الشبكة أو كلمة مرور الجهاز، ولا تعلن أن جهازك متصل لمجرد اختيارك للخيار.</p></div></div>
      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-2xl bg-white p-4 shadow-sm"><Smartphone className="h-5 w-5 text-blue-700"/><h3 className="mt-2 font-black">1. الهاتف هو البديل الفوري</h3><p className="mt-2 text-xs leading-6 text-slate-600">عند تعطل الكمبيوتر افتح HRB من جوال الكاشير المفوض؛ البيع يثبت في المصدر المركزي نفسه متى كانت الشبكة متاحة.</p></article>
        <article className="rounded-2xl bg-white p-4 shadow-sm"><ScanLine className="h-5 w-5 text-blue-700"/><h3 className="mt-2 font-black">2. اختر طريقة المسح</h3><p className="mt-2 text-xs leading-6 text-slate-600">القارئ السلكي المتصل بالكمبيوتر المتعطل لا ينتقل تلقائياً للجوال. استخدم كاميرا الهاتف الآن، أو قارئاً لاسلكياً متوافقاً تم اختباره، أو قارئاً سلكياً مع كمبيوتر بديل.</p></article>
        <article className="rounded-2xl bg-white p-4 shadow-sm"><Printer className="h-5 w-5 text-blue-700"/><h3 className="mt-2 font-black">3. اختبر الطباعة بلا بيع</h3><p className="mt-2 text-xs leading-6 text-slate-600">إذا ظهرت الطابعة في مربع طباعة الهاتف أو الكمبيوتر البديل فاطبع اختباراً غير تجاري. إن لم تظهر، احتفظ برقم الإيصال ولا تعيد البيع.</p></article>
        <article className="rounded-2xl bg-white p-4 shadow-sm"><Wifi className="h-5 w-5 text-blue-700"/><h3 className="mt-2 font-black">4. جسر طباعة اختياري</h3><p className="mt-2 text-xs leading-6 text-slate-600">لطباعة ثابتة من طابعة سلكية أو شبكية، يثبت الفني جسراً محلياً معتمداً على كمبيوتر الفرع بعد اختبار الطابعة. هذا مخرج طباعة وليس موصل بيانات.</p></article>
      </div>
      <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-6 text-amber-950"><strong>قرار واضح:</strong> لا تبدأ عملية طباعة أو بيع تجريبي ببيانات عميل. يؤكد الكاشير البيع فقط عندما يعرض HRB رقم الإيصال، ولا تتحول العملية المؤقتة إلى بيع أو فاتورة قبل تحقق الخادم.</p>
    </section>

    <section className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{optionalRetail.map((entry: any) => <article key={entry.id} className="rounded-2xl border border-border bg-card p-5"><PlugZap className="h-5 w-5 text-blue-600"/><h2 className="mt-3 font-black">{entry.nameAr}</h2><p className="mt-2 min-h-12 text-sm leading-6 text-muted-foreground">{entry.descriptionAr}</p><p className="mt-3 text-xs leading-5 text-amber-800">{entry.prerequisiteAr}</p><Link to={"/integrations?connector="+encodeURIComponent(entry.id)} className="mt-4 block rounded-xl bg-blue-700 p-3 text-center font-bold text-white">إعداد الخدمة وفحصها</Link></article>)}</section>

    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm"><div className="flex items-start gap-3"><FileCheck2 className="mt-0.5 h-6 w-6 text-blue-600"/><div><h2 className="font-black">إضافة خدمة اختيارية</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">تضيف هذه الخطوة عقداً قيد المراجعة فقط. لا تتصل المنصة بالمزوّد ولا تقرأ بياناته. تحتاج أولاً إلى إنشاء ملف مصدر قراءة فقط في شاشة أحداث المؤسسة.</p></div></div><div className="mt-5 grid gap-3 md:grid-cols-2"><label className="text-sm font-bold">نوع الخدمة<select value={providerKey} onChange={event => { setProviderKey(event.target.value as ProviderKey); setProfileId(""); }} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3">{providerOptions.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</select></label><label className="text-sm font-bold">اسم المزود أو النظام<input value={providerLabel} onChange={event => setProviderLabel(event.target.value)} maxLength={160} placeholder="مثال: اسم النظام وإصداره" className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3" /></label><label className="text-sm font-bold md:col-span-2">ملف المصدر<select value={profileId} onChange={event => setProfileId(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3"><option value="">اختر ملفاً متوافقاً قيد اعتمادك</option>{eligibleProfiles.map((profile: any) => <option key={profile.profile_id} value={profile.profile_id}>{profile.display_name} · {sourceKindLabel(String(profile.source_kind))}</option>)}</select></label></div><button type="button" onClick={() => void register()} disabled={!profileId || !providerLabel.trim() || create.isPending} className="mt-4 min-h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-50">تسجيل طلب الخدمة</button>{eligibleProfiles.length === 0 ? <p className="mt-3 text-sm text-amber-800">لا يوجد ملف مصدر متوافق قيد اعتمادك. هذا طبيعي قبل تسجيل مصدر قراءة فقط، ولا يعني أن الخدمة متصلة.</p> : null}{create.error ? <p className="mt-3 text-sm text-red-700">لم يُسجل الطلب. لا يتم حفظ أي سر أو محاولة اتصال عند الخطأ.</p> : null}</section>

    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-6 w-6 text-emerald-700"/><div><h2 className="font-black">حالة خدمات منشأتك</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">حالة «جاهز للاختبار» أو «قراءة فقط معتمدة» لا تعني اتصالاً بالمزود. تُعرض حالة الاتصال فقط بعد إيصال فحص فعلي.</p></div></div><div className="mt-4 space-y-3">{(contracts.data ?? []).map((contract: any) => <article key={contract.contract_id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border p-4"><div><p className="font-bold">{contract.provider_label || providerKeyLabel(String(contract.provider_key))}</p><p className="mt-1 text-xs text-muted-foreground">{sourceKindLabel(String(contract.source_kind))} · {adapterModeLabel(String(contract.adapter_mode))} · {contractStateLabel(String(contract.state))}</p><p className="mt-2 text-xs text-amber-800">لا اتصال مثبت ولا كتابة عكسية من المنصة.</p></div>{!["REVOKED","DISABLED"].includes(contract.state) ? <button type="button" onClick={() => revoke.mutate({ contractId: contract.contract_id, reason: "OWNER_OPTIONAL_SERVICE_DISABLED" })} disabled={revoke.isPending} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-red-200 px-3 text-sm font-bold text-red-700"><Power className="h-4 w-4"/>إيقاف الخدمة</button> : <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">موقفة</span>}</article>)}{(contracts.data ?? []).length === 0 ? <div className="rounded-xl bg-muted p-4 text-sm text-muted-foreground">لم تختر منشأتك خدمة ربط بعد؛ جميع الخيارات إضافية ولا تمنع تشغيل HRB الأساسي.</div> : null}</div></section>

    <aside className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-7 text-amber-950"><CircleAlert className="ml-2 inline h-5 w-5"/><strong>بوابة قبول البيانات الفعلية:</strong> قبل أي قراءة حقيقية، يجب أن تتطابق هوية المزود وإصداره، وثيقة واجهته الرسمية، صلاحية قراءة محددة، موافقة مالك المؤسسة، اختبار اصطناعي موثق، وقواعد الاحتفاظ والخصوصية. لا تقبل هذه الشاشة روابط مجهولة أو أسراراً أو ملفات فيديو.</aside><aside className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm leading-7 text-slate-700"><LockKeyhole className="ml-2 inline h-5 w-5"/><strong>فصل الشاشات:</strong> هذه صفحة مالك المؤسسة وليست صفحة مالك المنصة؛ لا تظهر للكاشير أو مدير الفرع أو المحاسب. لا تجعل الخدمة الاختيارية المستخدمين يرون وظائف أو سجلات لا تدخل في اختصاصهم.</aside>
  </main>;
}
