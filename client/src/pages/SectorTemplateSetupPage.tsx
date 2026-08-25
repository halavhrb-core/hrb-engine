import { useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, CheckCircle2, CircleDashed, Layers3, Loader2, Save, Sparkles, WandSparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";

type TemplateId = "SUPERMARKET_GROCERY" | "SPARE_PARTS" | "RESTAURANT_BUFFET" | "WORKSHOP" | "LOGISTICS" | "GENERAL_TRADING" | "SERVICES_OFFICE" | "FACTORY" | "FARM_AGRICULTURE" | "MULTI_BRANCH_COMPANY";

type Composition = {
  templateId: TemplateId;
  businessSize: "MICRO" | "SMALL" | "MEDIUM" | "ENTERPRISE";
  branchModel: "SINGLE" | "MULTI_BRANCH";
  warehouseModel: "NONE" | "SINGLE" | "CENTRAL_AND_BRANCH";
  posEnabled: boolean;
  accountingEnabled: boolean;
  deliveryEnabled: boolean;
  fleetEnabled: boolean;
  hrEnabled: boolean;
  complianceEnabled: boolean;
};

const initial: Composition = {
  templateId: "SUPERMARKET_GROCERY", businessSize: "SMALL", branchModel: "SINGLE", warehouseModel: "SINGLE",
  posEnabled: true, accountingEnabled: true, deliveryEnabled: false, fleetEnabled: false, hrEnabled: true, complianceEnabled: true,
};

const stepLabels: Record<string, string> = {
  BUSINESS_IDENTITY: "هوية المنشأة", ACCOUNTING: "المحاسبة", INVENTORY: "المخزون", CUSTOMERS_SUPPLIERS: "العملاء والموردون",
  USERS_EMPLOYEES: "المستخدمون والموظفون", POS_CASHIERS: "نقاط البيع والصناديق", LICENSES_COMPLIANCE: "التراخيص والامتثال",
  VEHICLES_GPS: "المركبات وGPS", CAMERAS: "الكاميرات", EXTERNAL_INTEGRATIONS: "التكاملات الخارجية",
};

function errorText(error: unknown) {
  return error && typeof error === "object" && "message" in error ? String((error as { message?: unknown }).message ?? "تعذر إكمال العملية") : "تعذر إكمال العملية";
}

function stateStyle(state: string) {
  if (state === "READY" || state === "RECONCILED") return "bg-emerald-100 text-emerald-800";
  if (state === "NEEDS_ATTENTION") return "bg-red-100 text-red-800";
  if (state === "NOT_STARTED") return "bg-slate-100 text-slate-600";
  return "bg-blue-100 text-blue-800";
}

export default function SectorTemplateSetupPage() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const [composition, setComposition] = useState<Composition>(initial);
  const [advanced, setAdvanced] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const catalog = trpc.sectorTemplateSetup.catalog.useQuery(undefined, { retry: 1 });
  const current = trpc.sectorTemplateSetup.current.useQuery(undefined, { retry: 1 });
  const preview = trpc.sectorTemplateSetup.preview.useQuery(composition, { retry: 1 });
  const exceptions = trpc.sectorTemplateSetup.exceptionSummary.useQuery(undefined, { retry: 1, enabled: false });
  const saveDraft = trpc.sectorTemplateSetup.saveDraft.useMutation();
  const applyDraft = trpc.sectorTemplateSetup.applyDraft.useMutation();

  const selected = useMemo(() => catalog.data?.templates.find((template) => template.id === composition.templateId), [catalog.data, composition.templateId]);
  const refresh = async () => Promise.all([utils.sectorTemplateSetup.current.invalidate(), utils.sectorTemplateSetup.preview.invalidate(), utils.modules.current.invalidate()]);

  const save = async () => {
    setNotice(null);
    try {
      await saveDraft.mutateAsync(composition);
      setNotice("تم حفظ خطة الإعداد في المستأجر الحالي. يمكنك المغادرة والعودة دون إعادة الاختيارات.");
      await refresh();
    } catch (error) { setNotice(errorText(error)); }
  };

  const apply = async () => {
    setNotice(null);
    try {
      const result = await applyDraft.mutateAsync();
      setNotice(`تم تطبيق وحدات القالب على إعدادات المؤسسة: ${result.enabledModules.join("، ")}. لا يُنشئ ذلك بيانات تشغيلية أو اتصالاً خارجياً.`);
      await refresh();
    } catch (error) { setNotice(errorText(error)); }
  };

  const reviewExceptions = async () => {
    setNotice(null);
    try {
      const result = await exceptions.refetch();
      if (!result.data) return;
      setNotice(result.data.reviewRequired
        ? `تحتاج المراجعة: ${result.data.needsReview} سجلات حجر أو ${result.data.reconciliationFailures} تسويات فاشلة أو ${result.data.reconciliationPending} تسويات معلقة.`
        : "لا توجد استثناءات أو فروقات موثقة في دفعات الاستقبال الحالية.");
    } catch (error) { setNotice(errorText(error)); }
  };

  if (catalog.isLoading || current.isLoading || preview.isLoading) return <div className="flex min-h-[420px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  if (catalog.isError || current.isError || preview.isError) return <main className="p-4 md:p-8" dir="rtl"><section className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center"><AlertTriangle className="mx-auto h-8 w-8 text-red-600" /><h1 className="mt-3 font-bold text-red-900">تعذر تحميل محرك القوالب</h1><p className="mt-2 text-sm text-red-700">لم تُطبق أي وحدة أو إعداد. أعد المحاولة لاحقاً.</p></section></main>;

  return <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl"><section className="mx-auto max-w-6xl space-y-5">
    <header className="rounded-2xl bg-gradient-to-br from-blue-950 to-slate-900 p-5 text-white md:p-7"><div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold text-blue-200">COMPOSABLE SECTOR TEMPLATE ENGINE</p><h1 className="mt-1 text-2xl font-bold md:text-3xl">جهّز مؤسستك بأقل عدد من الخطوات</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-200">اختر قالباً، عدّل الخيارات الضرورية فقط، ثم احفظ الخطة. الوحدات المتقدمة تبقى متاحة ولا تظهر إلا عند الحاجة.</p></div><button type="button" onClick={() => navigate("/activation")} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-4 py-2 text-sm font-bold hover:bg-white/10">رحلة التفعيل <ArrowLeft className="h-4 w-4" /></button></div></header>

    {notice && <section className="rounded-xl border border-border bg-white p-4 text-sm leading-6 text-foreground">{notice}</section>}

    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{catalog.data?.templates.map((template) => <button key={template.id} type="button" onClick={() => setComposition((value) => ({ ...value, templateId: template.id as TemplateId }))} className={`rounded-2xl border p-4 text-right transition ${composition.templateId === template.id ? "border-blue-500 bg-blue-50 shadow-sm" : "border-slate-200 bg-white hover:border-blue-200"}`}><p className="font-mono text-xs text-slate-500">{template.id}</p><h2 className="mt-2 font-bold text-slate-950">{template.labelAr}</h2><p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-600">{template.descriptionAr}</p><p className="mt-3 text-xs font-semibold text-blue-700">{template.modules.length} وحدات مقترحة</p></button>)}</section>

    <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]"><div className="space-y-5"><section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start gap-3"><Sparkles className="mt-0.5 h-5 w-5 text-blue-600" /><div><h2 className="font-bold text-slate-950">الإعداد السريع</h2><p className="mt-1 text-sm leading-6 text-slate-600">لا يُطلب اسم المنشأة أو رقم سجل أو بيانات مصدر في هذه المرحلة. ابدأ بالهيكل التشغيلي فقط.</p></div></div><div className="mt-4 grid gap-3 sm:grid-cols-3"><label className="text-sm font-medium text-slate-700">حجم المنشأة<select value={composition.businessSize} onChange={(event) => setComposition((value) => ({ ...value, businessSize: event.target.value as Composition["businessSize"] }))} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 px-3"><option value="MICRO">متناهية الصغر</option><option value="SMALL">صغيرة</option><option value="MEDIUM">متوسطة</option><option value="ENTERPRISE">كبيرة</option></select></label><label className="text-sm font-medium text-slate-700">الفروع<select value={composition.branchModel} onChange={(event) => setComposition((value) => ({ ...value, branchModel: event.target.value as Composition["branchModel"] }))} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 px-3"><option value="SINGLE">فرع واحد</option><option value="MULTI_BRANCH">متعدد الفروع</option></select></label><label className="text-sm font-medium text-slate-700">المستودعات<select value={composition.warehouseModel} onChange={(event) => setComposition((value) => ({ ...value, warehouseModel: event.target.value as Composition["warehouseModel"] }))} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 px-3"><option value="NONE">لا يوجد</option><option value="SINGLE">مستودع واحد</option><option value="CENTRAL_AND_BRANCH">مركزي وفروع</option></select></label></div><button type="button" onClick={() => setAdvanced((value) => !value)} className="mt-4 text-sm font-semibold text-blue-700">{advanced ? "إخفاء الخيارات المتقدمة" : "إظهار الخيارات المتقدمة"}</button>{advanced && <div className="mt-3 grid gap-2 sm:grid-cols-2">{([['posEnabled','نقاط البيع'],['accountingEnabled','المحاسبة'],['deliveryEnabled','التوصيل'],['fleetEnabled','الأسطول'],['hrEnabled','الموارد البشرية'],['complianceEnabled','الامتثال']] as const).map(([key,label]) => <label key={key} className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm"><input type="checkbox" checked={composition[key]} onChange={() => setComposition((value) => ({...value,[key]:!value[key]}))} />{label}</label>)}</div>}<div className="mt-5 flex flex-col gap-3 sm:flex-row"><button type="button" onClick={() => void save()} disabled={saveDraft.isPending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{saveDraft.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}حفظ خطة الإعداد</button><button type="button" onClick={() => void apply()} disabled={applyDraft.isPending || !current.data?.config} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-800 disabled:opacity-60">{applyDraft.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <WandSparkles className="h-4 w-4" />}تطبيق الوحدات بعد القبول النظامي</button></div></section>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start gap-3"><Layers3 className="mt-0.5 h-5 w-5 text-blue-600" /><div><h2 className="font-bold text-slate-950">اقتراح القالب: {selected?.labelAr}</h2><p className="mt-1 text-sm text-slate-600">الوحدات المقترحة من سجل الوحدات الكنسي وليست منصة أو قوالب تطبيق مستقلة.</p></div></div><div className="mt-4 flex flex-wrap gap-2">{(preview.data?.modules ?? []).map((module) => <span key={module} className="rounded-full bg-blue-50 px-3 py-1.5 font-mono text-xs text-blue-800">{module}</span>)}</div><p className="mt-4 text-sm text-slate-600">الأدوار الجاهزة: {(preview.data?.roleTemplateKeys ?? []).join("، ")}</p><p className="mt-2 text-sm text-slate-600">مصادر مقترحة: {(selected?.suggestedSourceMethods ?? []).join("، ")}</p></section></div>

    <aside className="space-y-4"><section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-bold text-slate-950">تقدم الإعداد</h2><p className="mt-1 text-sm text-slate-600">يبقى التقدم محفوظاً على المستأجر؛ لا توجد شاشة إعداد فارغة أو رحلة محلية فقط.</p><div className="mt-4 space-y-2">{current.data?.steps.map((step) => <div key={step.stepCode} className="flex items-center gap-2 rounded-lg border border-slate-100 p-2.5"><CircleDashed className="h-4 w-4 text-slate-400" /><span className="min-w-0 flex-1 text-sm text-slate-800">{step.order}. {stepLabels[step.stepCode] ?? step.stepCode}</span><span className={`rounded-full px-2 py-1 text-[10px] font-bold ${stateStyle(step.state)}`}>{step.state}</span></div>)}</div></section><section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-bold text-slate-950">اكتشاف المصادر</h2><p className="mt-2 text-sm leading-6 text-slate-600">هذه اقتراحات فقط من طرق المصادر المسجلة؛ لا تُفعَّل وحدات أو اتصال خارجي تلقائياً.</p>{(current.data?.autoDiscovery.sourceMethods ?? []).length === 0 ? <p className="mt-3 text-sm text-slate-500">لا توجد إشارات مصدر بعد.</p> : <><div className="mt-3 flex flex-wrap gap-2">{current.data?.autoDiscovery.sourceMethods.map((method) => <span key={method} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{method}</span>)}</div><p className="mt-3 text-sm text-slate-600">وحدات مقترحة للمراجعة: {(current.data?.autoDiscovery.moduleSuggestions ?? []).join("، ") || "لا يوجد"}</p></>}</section><section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-bold text-slate-950">المطابقة والاستثناءات</h2><p className="mt-2 text-sm leading-6 text-slate-600">نعرض ما وجده محرك الاستقبال فعلياً فقط؛ لا توجد أعداد افتراضية أو مؤشرات نجاح بدون لقطة وتسوية.</p><button type="button" onClick={() => void reviewExceptions()} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-800"><CheckCircle2 className="h-4 w-4" />مراجعة الاستثناءات</button></section></aside></section>
  </section></main>;
}
