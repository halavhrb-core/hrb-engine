import { indicators, localMode, matchLocalServices } from "@shared/growth-local";
import { useMemo, useState } from "react";
import LocalContentTools from "@/components/LocalContentTools";
import SectorLayout from "@/components/SectorLayout";
import {
  BarChart3,
  CheckCircle2,
  ClipboardList,
  FileSearch,
  Gauge,
  Image,
  Lightbulb,
  Loader2,
  Megaphone,
  PackageSearch,
  Rocket,
  ShieldCheck,
  Sparkles,
  Target,
  Video,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import type { AiBusinessServiceId, AiServiceActionMode } from "@shared/ai-business-services";

const NAV_ITEMS = [
  { path: "/sectors/ai", label: "خدمات النمو الذكية", icon: Sparkles },
] as const;

const MODE_LABELS: Record<AiServiceActionMode, { label: string; detail: string }> = {
  OPINION: { label: "أعطني الرأي", detail: "تحليل ورأي فقط دون تجهيز أو تنفيذ." },
  PROPOSE: { label: "اقترح الخطة", detail: "توصية وخطوات عملية قابلة للمراجعة." },
  PREPARE: { label: "جهّزها", detail: "تجهيز المادة أو الخطة داخل HRB دون أثر خارجي." },
  EXECUTE: { label: "نفّذ", detail: "ينفذ الآمن فقط، ويوقف الأثر الخارجي عند بوابة الاعتماد." },
};

const TIER_LABELS = {
  BASIC: "أساسية",
  ADVANCED: "متقدمة",
  ADD_ON: "إضافية",
} as const;

const STATUS_LABELS: Record<string, string> = {
  PROCESSING: "جاري العمل",
  NEEDS_INPUT: "ينتظر معلومات",
  READY: "جاهز",
  COMPLETED_READ_ONLY: "اكتمل التحليل",
  PREPARED_INTERNAL: "تم التجهيز داخل HRB",
  AWAITING_APPROVAL: "بانتظار الاعتماد",
  APPROVED_PENDING_DISPATCH: "معتمد — ينتظر قناة التنفيذ",
  BLOCKED: "متوقف",
  FAILED: "فشل",
  CANCELLED: "ملغي",
};

const SERVICE_ICONS: Record<string, typeof Sparkles> = {
  "market-area-study": FileSearch,
  "customer-study": Target,
  "market-competition-study": BarChart3,
  "dead-stock-recovery": PackageSearch,
  "supplier-price-search": PackageSearch,
  "customer-acquisition": Target,
  "growth-plan": Rocket,
  "landing-page": ClipboardList,
  "email-campaign": Megaphone,
  "brand-identity": Sparkles,
  "marketing-campaign": Megaphone,
  "ad-creative": Megaphone,
  "image-creative": Image,
  "video-creative": Video,
  "product-assortment": PackageSearch,
  "technology-improvement": Gauge,
};

type FactRow = { key: string; value: string };

type ActionResult = {
  actionId: string;
  serviceId: string;
  mode: string;
  status: string;
  result: {
    status: "READY" | "NEEDS_INPUT";
    summary: string;
    recommendation: string;
    steps: string[];
    evidence_gaps: string[];
    required_inputs: string[];
    metrics: Array<{ label: string; value: string }>;
    artifacts?: Array<{ kind: string; title: string; body: string; channel: string; reviewStatus: string }>;
    proposed_actions: Array<{ action: string; external_effect: boolean }>;
  };
  approvalRequired: boolean;
  correlationId: string;
};

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message?: unknown }).message ?? "تعذر إكمال الخدمة");
  }
  return "تعذر إكمال الخدمة";
}

export default function AISector() {
  const catalogQuery = trpc.chat.catalog.useQuery(undefined, { retry: 1, staleTime: 60_000 });
  const modulesQuery = trpc.modules.current.useQuery(undefined, { retry: 1, staleTime: 30_000 });
  const recentQuery = trpc.chat.recent.useQuery({ limit: 12 }, { retry: 1, refetchOnWindowFocus: false });
  const runMutation = trpc.chat.run.useMutation();
  const localMutation = trpc.chat.runLocal.useMutation({ retry: false });
  const busy = localMutation.isPending || runMutation.isPending;
  const [measure, setMeasure] = useState({left:"",right:"",period:"",evidence:""});
  const [question, setQuestion] = useState("");
  const approveMutation = trpc.chat.approveExternalAction.useMutation();
  const [selectedServiceId, setSelectedServiceId] = useState<AiBusinessServiceId | null>(null);
  const [objective, setObjective] = useState("");
  const [facts, setFacts] = useState<FactRow[]>([]);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [proofreadDraft, setProofreadDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const services = catalogQuery.data?.services ?? [];
  const matches = matchLocalServices(services, question);
  const selectedService = useMemo(
    () => services.find(service => service.id === selectedServiceId) ?? null,
    [services, selectedServiceId],
  );
  const permissions = new Set(modulesQuery.data?.access.permissions ?? []);
  const canPrepare = permissions.has("ai_services_prepare");
  const canExecute = permissions.has("ai_services_execute");
  const canApprove = permissions.has("ai_services_approve");

  const canUseMode = (mode: AiServiceActionMode) => {
    if (mode === "PREPARE") return canPrepare;
    if (mode === "EXECUTE") return canExecute;
    return permissions.has("ai_services");
  };

  const setFact = (index: number, field: keyof FactRow, value: string) => {
    setFacts(current => current.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : row));
  };

  const setServiceFact = (key: string, value: string) => {
    setFacts(current => {
      const index = current.findIndex(row => row.key === key);
      if (index === -1) return [...current, { key, value }];
      return current.map((row, rowIndex) => rowIndex === index ? { ...row, value } : row);
    });
  };

  const runService = async (mode: AiServiceActionMode, local = false) => {
    if (!canUseMode(mode)) {
      setNotice("هذا الزر غير مفوض لهذا الدور. يمكن لمدير المؤسسة تعديل الصلاحية دون توسيع بقية صلاحيات الحساب.");
      return;
    }
    if (!selectedServiceId) {
      setNotice("اختر الخدمة أولاً.");
      return;
    }
    if (objective.trim().length < 3) {
      setNotice("اكتب الهدف المطلوب من الخدمة بجملة واضحة.");
      return;
    }
    const missingRequired = (selectedService?.inputFields ?? [])
      .filter(field => field.required && !facts.find(row => row.key === field.key)?.value.trim())
      .map(field => field.labelAr);
    if (missingRequired.length > 0) {
      setNotice(`أكمل المدخلات المطلوبة أولاً: ${missingRequired.join("، ")}`);
      return;
    }
    setNotice(null);
    setResult(null);
    const factMap = Object.fromEntries(
      facts
        .map(row => [row.key.trim(), row.value.trim()] as const)
        .filter(([key, value]) => key.length > 0 && value.length > 0),
    );
    try {
      const response = local ? await localMutation.mutateAsync({
        serviceId: selectedServiceId,
        objective: objective.trim(),
        facts: selectedService?.executionPolicy === "READ_ONLY_ANALYSIS" ? {...factMap, ...measure} : factMap,
      }) : await runMutation.mutateAsync({
        serviceId: selectedServiceId,
        mode,
        objective: objective.trim(),
        facts: factMap,
        sourceRefs: [],
        allowExternalProcessing: true,
      });
      setResult(response as ActionResult);
      void recentQuery.refetch();
      if (local) {
        setNotice("إيصال محلي " + response.correlationId + " · لم يتم إرسال أي طلب خارجي.");
      } else if (response.status === "NEEDS_INPUT") {
        setNotice("لم تخمّن HRB المعلومات الناقصة؛ المطلوب ظاهر في النتيجة أدناه.");
      } else if (response.approvalRequired) {
        setNotice("تم تجهيز الإجراء، وتوقف قبل الأثر الخارجي إلى أن يعتمده صاحب صلاحية الاعتماد.");
      } else {
        setNotice("اكتملت الخدمة ضمن حدود الصلاحيات الحالية دون محادثة أو أثر خارجي غير مصرح.");
      }
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  const approve = async () => {
    if (!result?.actionId || !canApprove) return;
    setNotice(null);
    try {
      await approveMutation.mutateAsync({ actionId: result.actionId });
      setResult(current => current ? { ...current, status: "APPROVED_PENDING_DISPATCH", approvalRequired: true } : current);
      void recentQuery.refetch();
      setNotice("تم الاعتماد. أصبح الإجراء جاهزاً لمسار التنفيذ المتخصص، ولم يُرسل أو يُنشر أو يُنفق شيء من هذه الشاشة.");
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  return (
    <SectorLayout
      sectorName="خدمات النمو الذكية"
      sectorColor="from-violet-600 to-indigo-800"
      navItems={NAV_ITEMS}
      sectorIcon={Sparkles}
    >
      <div className="space-y-6" dir="rtl">
        <section className="rounded-3xl border border-violet-500/20 bg-gradient-to-br from-violet-500/10 via-background to-background p-5 md:p-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-1 h-6 w-6 shrink-0 text-violet-600" />
            <div>
              <h1 className="text-2xl font-black text-foreground">اختر خدمة واضغط ما تريده منها</h1>
              <p className="mt-2 max-w-4xl text-sm leading-7 text-muted-foreground">
                لا توجد دردشة مع نموذج ذكاء اصطناعي. HRB تستخدم وكلاءها في الخلفية لتنفيذ خدمة محددة، وتعيد نتيجة منظمة. إذا نقصت المعلومات تتوقف وتطلب المطلوب بدلاً من التخمين، وأي إرسال أو نشر أو إنفاق أو أثر خارجي يبقى خلف الاعتماد.
              </p>
            </div>
          </div>
        </section>

        {catalogQuery.isLoading ? (
          <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> تحميل الخدمات المصرح بها
          </div>
        ) : catalogQuery.isError ? (
          <section className="rounded-2xl border border-red-500/20 bg-red-500/5 p-4 text-sm text-red-700">
            {catalogQuery.error.message}
          </section>
        ) : (
          <section>
            <div className="mb-3">
              <h2 className="font-black text-foreground">الخدمات</h2>
              <p className="mt-1 text-xs text-muted-foreground">ظهور الخدمة لا يمنح تجهيزاً أو تنفيذاً أو اعتماداً. كل مستوى صلاحية منفصل ويتحقق منه الخادم.</p>
            </div>
            <label className="mb-4 block font-bold">وكيل شات العملاء · ما الخدمة التي تحتاجها؟
              <input className="mt-2 block w-full rounded-lg border bg-background p-3 font-normal"
                maxLength={160} placeholder="أريد دراسة جدوى" value={question}
                onChange={event => setQuestion(event.target.value)} />
            </label>
            {question.trim() && <p className="mb-3 text-sm" role="status">
              {matches.length ? "اختر الخدمة الأقرب وسأعرض الحقول اللازمة. بقي سؤالك على الجهاز." :
                "لم أجد تطابقاً. جرّب اسم الخدمة أو امسح البحث لعرض الكتالوج."}
            </p>}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {matches.map(service => {
                const Icon = SERVICE_ICONS[service.id] ?? Lightbulb;
                const selected = selectedServiceId === service.id;
                return (
                  <button
                    type="button"
                    key={service.id}
                    disabled={busy}
                    onClick={() => {
                      setSelectedServiceId(service.id);
                      setMeasure({left:"",right:"",period:"",evidence:""});
                      setFacts(service.inputFields.map(field => ({ key: field.key, value: "" })));
                      setResult(null);
                      setNotice(null);
                    }}
                    className={`rounded-2xl border p-4 text-right transition ${selected ? "border-violet-500 bg-violet-500/10 ring-2 ring-violet-500/10" : "border-border bg-card hover:border-violet-500/30 hover:bg-muted/40"}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-500/10">
                        <Icon className="h-5 w-5 text-violet-600" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-black text-foreground">{service.labelAr}</p>
                          <span className="rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] font-black text-violet-700">{TIER_LABELS[service.tier]}</span>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-muted-foreground">{service.descriptionAr}</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {selectedService && (
          <section className="rounded-3xl border border-border bg-card p-5 shadow-sm md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-violet-600">الخدمة المختارة</p>
                <h2 className="mt-1 text-xl font-black text-foreground">{selectedService.labelAr}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{selectedService.descriptionAr}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full border border-violet-500/20 bg-violet-500/10 px-3 py-1 text-xs font-black text-violet-700">{TIER_LABELS[selectedService.tier]}</span>
                <span className="rounded-full border border-border bg-muted px-3 py-1 text-xs font-bold text-muted-foreground">{selectedService.executionPolicy}</span>
              </div>
            </div>

            <label className="mt-5 block text-sm font-bold text-foreground">
              ما النتيجة التي تريدها؟
              <textarea
                value={objective}
                onChange={event => setObjective(event.target.value)}
                rows={3}
                maxLength={1200}
                placeholder="مثال: أريد خطة لتصريف الأصناف الراكدة خلال 30 يوماً مع المحافظة على هامش الربح."
                className="mt-2 w-full resize-y rounded-xl border border-border bg-background px-3 py-3 text-sm font-normal outline-none focus:border-violet-500"
              />
            </label>

            <div className="mt-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-foreground">مدخلات هذه الخدمة</p>
                  <p className="mt-1 text-xs text-muted-foreground">تتغير الحقول تلقائياً حسب الخدمة المختارة؛ لا تطلب HRB بيانات لا تحتاجها.</p>
                </div>
                <button type="button" onClick={() => setFacts(current => [...current, { key: "", value: "" }])} className="text-xs font-bold text-violet-600">+ معلومة إضافية</button>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {selectedService.inputFields.map(field => (
                  <label key={field.key} className="text-sm font-bold text-foreground">
                    {field.labelAr}{field.required ? <span className="mr-1 text-red-600">*</span> : null}
                    <input
                      value={facts.find(row => row.key === field.key)?.value ?? ""}
                      onChange={event => setServiceFact(field.key, event.target.value)}
                      placeholder={field.placeholderAr}
                      className="mt-2 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-normal"
                    />
                  </label>
                ))}
              </div>
              <div className="mt-3 space-y-2">
                {facts.map((row, index) => selectedService.inputFields.some(field => field.key === row.key) ? null : (
                  <div key={`extra-${index}`} className="grid gap-2 sm:grid-cols-[180px_1fr]">
                    <input value={row.key} onChange={event => setFact(index, "key", event.target.value)} placeholder="نوع المعلومة" className="rounded-xl border border-border bg-background px-3 py-2 text-sm" />
                    <input value={row.value} onChange={event => setFact(index, "value", event.target.value)} placeholder="المعلومة المؤكدة فقط" className="rounded-xl border border-border bg-background px-3 py-2 text-sm" />
                  </div>
                ))}
              </div>
            </div>

            <aside className="mt-5 rounded-xl border border-emerald-600/30 p-4">
              <h3 className="font-bold">المعالجة المحلية داخل المنصة</h3>
              <p className="my-2 text-sm">تُحفظ المدخلات والنتيجة في سجل المنشأة دون إرسالها لمزود خارجي. تكرار المدخلات نفسها يسترجع الإيصال السابق.</p>
              {selectedService.executionPolicy === "READ_ONLY_ANALYSIS" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  {(["left","right","period","evidence"] as const).map((key,i) => (
                    <label key={key} className="text-sm">
                      {[...indicators[selectedService.id].slice(0,2),"فترة القياس","مرجع الأرقام"][i]}
                      <input className="mt-1 block w-full rounded-lg border bg-background p-2"
                        value={measure[key]} maxLength={160}
                        onChange={event => setMeasure({...measure,[key]:event.target.value})} />
                    </label>
                  ))}
                </div>
              )}
              <button type="button" className="mt-3 rounded-xl bg-emerald-800 p-3 font-bold text-white disabled:opacity-50"
                disabled={busy || !canUseMode(localMode(selectedService))}
                onClick={() => void runService(localMode(selectedService), true)}>
                {busy ? "جارٍ العمل…" : selectedService.executionPolicy === "READ_ONLY_ANALYSIS" ? "احسب المؤشر الأولي" :
                  selectedService.executionPolicy === "INTERNAL_ARTIFACT" ? "أنشئ مسودة نصية" : "احفظ طلباً للاعتماد"}
              </button>
            </aside>
            <p className="mt-5 text-sm font-bold">الخيارات التالية تتطلب معالجة خارجية بموافقة مسبقة</p>
            <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {(Object.keys(MODE_LABELS) as AiServiceActionMode[]).map(mode => {
                const allowed = canUseMode(mode);
                return (
                  <button
                    type="button"
                    key={mode}
                    disabled={busy || !allowed}
                    onClick={() => void runService(mode)}
                    title={allowed ? MODE_LABELS[mode].detail : "هذا الدور لا يملك صلاحية هذا المستوى"}
                    className={`min-h-20 rounded-2xl border px-3 py-3 text-right transition disabled:cursor-not-allowed disabled:opacity-50 ${mode === "EXECUTE" ? "border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/15" : "border-border bg-background hover:bg-muted"}`}
                  >
                    <p className="font-black text-foreground">{runMutation.isPending ? "جاري العمل…" : MODE_LABELS[mode].label}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">{allowed ? MODE_LABELS[mode].detail : "غير مفوض لهذا الدور"}</p>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="rounded-3xl border border-border bg-card p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-black text-foreground">آخر عمليات الخدمات</h2>
              <p className="mt-1 text-xs text-muted-foreground">حالة تشغيلية مختصرة داخل هذه المؤسسة فقط. لا تعرض هذه القائمة حقائق الطلب أو بيانات العميل.</p>
            </div>
            <button type="button" onClick={() => void recentQuery.refetch()} disabled={recentQuery.isFetching} className="rounded-xl border border-border bg-background px-3 py-2 text-xs font-bold text-foreground disabled:opacity-50">
              {recentQuery.isFetching ? "جاري التحديث…" : "تحديث الحالة"}
            </button>
          </div>
          {recentQuery.isError ? (
            <p className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-sm text-amber-900">تعذر قراءة سجل العمليات الآن.</p>
          ) : (recentQuery.data?.actions.length ?? 0) === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">لا توجد عمليات خدمات مسجلة لهذه المؤسسة بعد.</p>
          ) : (
            <div className="mt-4 grid gap-2 lg:grid-cols-2">
              {recentQuery.data?.actions.map(action => {
                const service = services.find(item => item.id === action.serviceId);
                return (
                  <article key={action.actionId} className="rounded-2xl border border-border bg-background p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-black text-foreground">{service?.labelAr ?? action.serviceId}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{action.mode} · {new Date(action.createdAt).toLocaleString("ar-SA")}</p>
                      </div>
                      <span className="rounded-full border border-violet-500/20 bg-violet-500/10 px-2.5 py-1 text-[11px] font-bold text-violet-700">{STATUS_LABELS[action.status] ?? action.status}</span>
                    </div>
                    {action.approvalRequired && <p className="mt-3 text-xs font-bold text-amber-800">هذا الإجراء له أثر خارجي ويبقى خلف الاعتماد/قناة التنفيذ المتخصصة.</p>}
                    <p className="mt-2 text-[11px] text-muted-foreground">مرجع التدقيق: {action.correlationId}</p>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <LocalContentTools canPrepare={canPrepare} draft={proofreadDraft} />

        {notice && <section className="rounded-2xl border border-border bg-muted/40 p-4 text-sm leading-6 text-foreground">{notice}</section>}

        {result && (
          <section className="space-y-4 rounded-3xl border border-emerald-500/20 bg-emerald-500/5 p-5 md:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-1 h-6 w-6 shrink-0 text-emerald-600" />
                <div>
                  <p className="text-xs font-bold text-emerald-700">نتيجة HRB</p>
                  <h2 className="mt-1 text-lg font-black text-foreground">{result.result.summary}</h2>
                </div>
              </div>
              <span className="rounded-full border border-emerald-500/20 bg-background px-3 py-1 text-xs font-bold text-emerald-700">{result.status}</span>
            </div>

            <article className="rounded-2xl border border-border bg-background p-4">
              <p className="text-xs font-bold text-muted-foreground">التوصية</p>
              <p className="mt-2 text-sm leading-7 text-foreground">{result.result.recommendation}</p>
            </article>

            {(result.result.artifacts ?? []).map((artifact, index) => (
              <article key={index} className="rounded-2xl border border-border bg-background p-4">
                <h3 className="font-bold">{artifact.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">مسودة للمراجعة{artifact.channel ? ` · ${artifact.channel}` : ""}</p>
                <pre className="mt-3 whitespace-pre-wrap break-words font-sans text-sm leading-7">{artifact.body}</pre>
                <button type="button" className="mt-3 rounded-xl border px-3 py-2 text-sm" onClick={() => {
                  const blob = new Blob([artifact.body], { type: "text/plain;charset=utf-8" });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url; link.download = `hrb-content-${index + 1}.txt`; link.click();
                  URL.revokeObjectURL(url);
                }}>تحميل المادة</button>
                <button type="button" disabled={!canPrepare} className="mr-2 rounded-xl border px-3 py-2 text-sm" onClick={() => setProofreadDraft(artifact.body)}>تدقيق المادة</button>
              </article>
            ))}

            {result.result.steps.length > 0 && (
              <article className="rounded-2xl border border-border bg-background p-4">
                <p className="font-bold text-foreground">الخطوات</p>
                <ol className="mt-2 space-y-2 text-sm leading-6 text-muted-foreground">
                  {result.result.steps.map((step, index) => <li key={`${index}-${step}`}>{index + 1}. {step}</li>)}
                </ol>
              </article>
            )}

            {result.result.required_inputs.length > 0 && (
              <article className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4">
                <p className="font-bold text-amber-900">معلومات مطلوبة قبل إكمال النتيجة</p>
                <ul className="mt-2 space-y-1 text-sm leading-6 text-amber-900/80">
                  {result.result.required_inputs.map(item => <li key={item}>• {item}</li>)}
                </ul>
              </article>
            )}

            {result.result.metrics.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {result.result.metrics.map(metric => (
                  <article key={`${metric.label}-${metric.value}`} className="rounded-2xl border border-border bg-background p-3">
                    <p className="text-xs text-muted-foreground">{metric.label}</p>
                    <p className="mt-1 font-black text-foreground">{metric.value}</p>
                  </article>
                ))}
              </div>
            )}

            {result.approvalRequired && result.status === "AWAITING_APPROVAL" && (
              <section className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                  <div className="flex-1">
                    <p className="font-black text-amber-950">توقف التنفيذ عند بوابة الاعتماد</p>
                    <p className="mt-1 text-sm leading-6 text-amber-900/80">لم تُرسل رسالة ولم تُنشر حملة ولم يحدث إنفاق. الاعتماد لا يمنح صلاحية جديدة؛ يتطلب صلاحية اعتماد الخدمات الذكية داخل نفس المؤسسة.</p>
                    {canApprove ? (
                      <button type="button" disabled={approveMutation.isPending} onClick={() => void approve()} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-bold text-white disabled:opacity-60">
                        {approveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                        اعتماد الإجراء
                      </button>
                    ) : (
                      <p className="mt-3 text-xs font-bold text-amber-900">بانتظار مستخدم يملك صلاحية اعتماد الأثر الخارجي.</p>
                    )}
                  </div>
                </div>
              </section>
            )}
          </section>
        )}
      </div>
    </SectorLayout>
  );
}
