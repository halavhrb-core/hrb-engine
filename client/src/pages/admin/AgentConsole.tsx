import "./AgentConsole.css";
import { agentSourceSummary } from "./agentSourceSummary";
import OwnerCoordinatorStatus from "@/components/OwnerCoordinatorStatus";
import { EliasOperationsProvider } from "@/components/EliasOperations";
import OwnerN8nChat from "@/components/OwnerN8nChat";
import { readMissionReceipts, type MissionReceipt } from "./missionReceipt";
import { useMemo, useRef, useState } from "react";
import { EliasToolsContext, type EliasTools } from "@/components/EliasToolsContext";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";
import { Bot, Boxes, Calculator, CheckCircle2, Database, Loader2, Plug, Search, Send, Settings, Shield, Truck, Users, XCircle } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import OwnerExecutionWorkspace from "@/components/OwnerExecutionWorkspace";

const AGENT_META: Record<string, { purpose: string; examples: string; icon: typeof Bot }> = {
  "platform-maintenance": {
    purpose: "الخادم، PostgreSQL، GitHub، n8n، النشر، الاختبارات وحالة المنصة.",
    examples: "مثال: افحص حالة النشر أو ما العائق التشغيلي الحالي؟",
    icon: Settings,
  },
  accounting: {
    purpose: "الحسابات والقيود والفواتير والتكامل المالي وربط أنظمة ERP.",
    examples: "مثال: ما متطلبات ربط النظام المحاسبي بهذا المصدر؟",
    icon: Calculator,
  },
  "saudi-compliance": {
    purpose: "الخصوصية والامتثال السعودي وبوابات قبول البيانات والسياسات المعتمدة.",
    examples: "مثال: ما شروط إدخال بيانات حقيقية وفق مصادر HRB المعتمدة؟",
    icon: Shield,
  },
  logistics: {
    purpose: "الشحنات والأسطول والرحلات والمركبات وGPS والخرائط والتشغيل اللوجستي.",
    examples: "مثال: ما المتطلبات المثبتة لتتبع الرحلة؟",
    icon: Truck,
  },
  "spare-parts": {
    purpose: "قطع الغيار والمخزون والمستودعات وحركة الأصناف والشراء والبيع.",
    examples: "مثال: ما قواعد إدارة مخزون قطع الغيار المسجلة؟",
    icon: Boxes,
  },
  integrations: {
    purpose: "API وOAuth وWebhooks والمفاتيح والموصلات وربط مزودي الخدمات.",
    examples: "مثال: ما حالة ربط Google أو Microsoft أو مزود AI؟",
    icon: Plug,
  },
  "tenant-context": {
    purpose: "متابعة خدمات المنشأة ومقارنة البنود الموثقة بأسعار الجملة الموقّعة.",
    examples: "راجع فروق فواتير المنشأة.", icon: Users,
  },
  inventory: {
    purpose: "المخزون والمشتريات ومقايسة أسعار البنود المطابقة.",
    examples: "ما فروق أسعار المشتريات؟", icon: Calculator,
  },
  "market-research": {
    purpose: "رصد السوق السعودي حسب القطاع ومتابعة الأنظمة والعروض العامة.",
    examples: "ما مصادر رصد أسعار الجملة؟",
    icon: Search,
  },
  "customer-onboarding": {
    purpose: "تسجيل المؤسسات والعضويات والصلاحيات والتجربة والاشتراكات والدخول.",
    examples: "مثال: ما خطوات تسجيل مؤسسة وتشغيل التجربة؟",
    icon: Users,
  },
};

function businessAgent(id: string) {
  return !/^(?:agriculture(?:-|$)|showcase-(?:hosting|publishing)$|office(?:-|$))/.test(id);
}

const providerNames: Record<string, string> = {
  EliasOps: "تنفيذ إلياس",
  n8n: "الأوامر العامة عبر n8n",
  OpenAI: "أوبن إيه آي",
  Anthropic: "أنثروبيك",
  DeepSeek: "ديب سيك",
  "Gemini/Google": "جيميني من جوجل",
  Microsoft: "مايكروسوفت",
  GitHub: "جيت هب",
  HRB705: "قناة HRB705",
};

const capabilityLabels: Record<string, string> = {
  EXECUTION_READY: "مفعّل في الإعدادات",
  CONNECTED: "يوجد مفتاح على الخادم",
  READ_ONLY: "قراءة فقط",
  AUTH_REQUIRED: "بانتظار التفعيل",
  UNAVAILABLE: "غير مهيّأ",
};

function BoolState({ value }: { value: boolean }) {
  return <Badge className={value ? "bg-green-700" : "bg-amber-700"}>{value ? "مفعّل" : "غير مفعّل"}</Badge>;
}

type PriceAudit = inferRouterOutputs<AppRouter>["sourceAgent"]["tenantPriceAudit"];

function PriceComparison({ audit }: { audit: PriceAudit | { status: "AUDIT_UNAVAILABLE" } }) {
  if ("status" in audit) return <p className="text-sm text-amber-300">تعذّر فحص أسعار المشتريات الآن.</p>;
  const { customer_invoices: customers, supplier_invoice_lines: lines } = audit;
  return (
    <section className="space-y-2 rounded-xl border border-cyan-900/70 p-4 text-sm" aria-label="مقارنة أسعار المشتريات">
      <h3 className="font-semibold text-cyan-100">مقارنة أسعار المشتريات بأسعار الجملة</h3>
      <p>راجعنا {lines.reviewed} بندًا من استلامات الموردين{lines.truncated ? " الأحدث فقط" : ""}. تعذّرت مقارنة {lines.unmatched} منها.</p>
      {customers.status === "MISSING_PRODUCT_LINES" && (
        <p className="text-gray-300">فواتير العملاء ({customers.count}) خارج المقارنة لغياب تفاصيل الأصناف وأسعار الوحدات.</p>
      )}
      {audit.snapshot !== "VERIFIED" ? (
        <p className="text-amber-300">{audit.snapshot === "NOT_CONFIGURED" ? "لم يُضبط مصدر أسعار الجملة." : "تعذّر التحقق من مصدر أسعار الجملة."}</p>
      ) : lines.comparisons.length === 0 ? (
        <p className="text-amber-300">لا توجد بنود قابلة للمقارنة مع الأسعار المعتمدة.</p>
      ) : (
        <div className="max-h-80 overflow-auto">
          <table className="w-full whitespace-nowrap text-right text-xs tabular-nums">
            <caption className="py-2 text-right text-gray-300">الأسعار بالريال للقطعة. الفرق هو سعر الشراء مطروحًا منه سعر الجملة.</caption>
            <thead><tr>{["البند", "الشراء", "الجملة", "الفرق", "وقت رصد الجملة (UTC)"].map(label => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
            <tbody>
              {lines.comparisons.map(row => (
                <tr className="border-t border-gray-800" key={row.receipt_id + "/" + row.line_id}>
                  <th scope="row" className="p-2"><bdi>{row.line_id}</bdi></th>
                  <td className="p-2"><bdi>{row.actual_unit_price}</bdi></td>
                  <td className="p-2"><bdi>{row.reference_unit_price}</bdi></td>
                  <td className="p-2"><bdi dir="ltr">{row.unit_delta}</bdi> {row.direction === "ABOVE" ? "أعلى" : row.direction === "BELOW" ? "أقل" : "مساوٍ"}</td>
                  <td className="p-2"><time dir="ltr" dateTime={row.observed_at}>{row.observed_at.replace("T", " ").replace(/Z$/, "")}</time></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function AgentConsole({ embedded = false }: { embedded?: boolean }) {
  const auth = useAuth();
  // Discard mutation results and form state on user, membership or permission changes.
  const user = auth.user;
  const scope = JSON.stringify([user?.id, user?.tenantId, user?.role, user?.status, user?.isPlatformOwner]);
  return <ScopedAgentConsole key={scope} auth={auth} embedded={embedded} />;
}

function ScopedAgentConsole({ auth, embedded }: { auth: ReturnType<typeof useAuth>; embedded: boolean }) {
  const { user, loading } = auth;
  const [selectedAgentId, setSelectedAgentId] = useState<string>("auto");
  const [question, setQuestion] = useState("");
  const [showRequests, setShowRequests] = useState(false);
  const specialists = useRef<HTMLDetailsElement>(null);
  const requests = useRef<HTMLDivElement>(null);

  const canUseOwnerConsole = user?.role === "admin" && user.isPlatformOwner === true
    && user.status === "active" && !auth.error;
  const agentsQ = trpc.sourceAgent.listAgents.useQuery(undefined, {
    enabled: canUseOwnerConsole,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const askMut = trpc.sourceAgent.ask.useMutation();
  const selectAgent = (id: string) => {
    askMut.reset();
    setSelectedAgentId(id);
  };
  const [selectedMissionId, setSelectedMissionId] = useState("homepage");
  const missionsQ = trpc.sourceAgent.missions.useQuery(undefined, { enabled: canUseOwnerConsole, retry: false, refetchOnWindowFocus: false });
  const auditMut = trpc.sourceAgent.runMissionAudit.useMutation({ retry: false });
  const batchMut = trpc.sourceAgent.auditBusinessSources.useMutation({ retry: false });
  const [receipts, setReceipts] = useState(() => new Map<string, MissionReceipt>());
  const [auditError, setAuditError] = useState(false);
  const auditing = useRef(false);
  const pending = auditMut.isPending || batchMut.isPending;
  // Keep chat results independent of the specialist forms below.
  const chatAsk = trpc.sourceAgent.ask.useMutation();
  const chatAudit = trpc.sourceAgent.runMissionAudit.useMutation();
  const chatCapabilities = trpc.ownerExecution.capabilities.useQuery(undefined, {
    enabled: false,
    retry: false,
    refetchOnWindowFocus: false,
  });
  // Apply the same Business boundary to mission buttons and agent cards.
  const missions = (missionsQ.data?.missions ?? []).filter(mission => businessAgent(mission.agentId));
  const checked = missions.filter(m => receipts.has(m.id));
  const incomplete = checked.filter(m => receipts.get(m.id)?.missing.length);

  async function audit(mission?: typeof missions[number]) {
    if (auditing.current || !missions.length || missionsQ.error || !canUseOwnerConsole) return;
    auditing.current = true;
    setAuditError(false);
    setReceipts(previous => {
      const kept = new Map(previous);
      if (mission) kept.delete(mission.id);
      else kept.clear();
      return kept;
    });
    try {
      const response = mission ? await auditMut.mutateAsync({ missionId: mission.id }) : await batchMut.mutateAsync();
      const verified = readMissionReceipts(response, mission ? [mission] : missions, !mission);
      if (!verified) throw new Error("Invalid audit receipt");
      setReceipts(previous => new Map([...previous, ...verified]));
    } catch {
      setAuditError(true);
    } finally {
      auditing.current = false;
    }
  }
  const agents = useMemo(() => (agentsQ.data?.agents ?? []).filter(agent => businessAgent(agent.id)), [agentsQ.data?.agents]);
  const selectedAgent = useMemo(
    () => agents.find(agent => agent.id === selectedAgentId),
    [agents, selectedAgentId],
  );
  const result = askMut.data as any;
  const response = askMut.data;
  const priceAudit = user?.isPlatformOwner && user.status === "active" && user.tenantId
    && !auth.error && askMut.isSuccess && response && "price_audit" in response
    && response.tenant_scope === "SERVER_VERIFIED_MEMBERSHIP"
    && (response.agent_id === "inventory" || response.agent_id === "tenant-context")
    && (selectedAgentId === "auto" || selectedAgentId === response.agent_id)
    && agents.some(agent => agent.id === response.agent_id && agent.zone === "sovereign")
    ? response.price_audit : undefined;
  const summary = agentSourceSummary(result ?? {});
  const runtime = result?.runtime_status as any;
  const shellClassName = embedded
    ? "rounded-2xl border border-slate-800 bg-[oklch(0.09_0.025_255)] p-4 text-white md:p-6"
    : "min-h-full bg-[oklch(0.09_0.025_255)] p-3 text-white md:p-6";

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-[oklch(0.09_0.025_255)]"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  }
  if (!user || !canUseOwnerConsole) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[oklch(0.09_0.025_255)] text-white" dir="rtl">
        <Shield className="h-14 w-14 text-red-500" />
        <h1 className="text-xl font-bold">ممنوع الوصول</h1>
        <p className="text-sm text-gray-400">وحدة الوكلاء الخاصة مخصصة لمالك HRB فقط.</p>
      </div>
    );
  }

  const chatAgents = agentsQ.isError ? [] : agents.filter(agent => agent.enabled);
  const chatMissions = missionsQ.isError ? [] : missions.filter(mission =>
    mission.sourceAgentRegistered && chatAgents.some(agent => agent.id === mission.agentId),
  );
  const canOpenRequests = !!user.tenantId && user.tenantId !== "platform";
  const fromSpecialist = user.tenantId && user.tenantId !== "platform" && result && !result.price_audit && !askMut.error;
  const chatTools: EliasTools = {
    agents: chatAgents.map(agent => ({
      id: agent.id, name: agent.name_ar, detail: AGENT_META[agent.id]?.purpose ?? agent.domain,
    })),
    missions: chatMissions.map(mission => ({
      id: mission.id, agentId: mission.agentId, name: mission.title, detail: mission.scope,
    })),
    canConfigureAI: Boolean(user.tenantId),
    openRequests: canOpenRequests ? () => {
      if (specialists.current) specialists.current.open = true;
      setShowRequests(true);
      requestAnimationFrame(() => {
        requests.current?.focus({ preventScroll: true });
        requests.current?.scrollIntoView({ block: "start" });
      });
    } : undefined,
    async ask(id, question) {
      const agent = chatAgents.find(item => item.id === id);
      if (!agent) throw new Error("الوكيل غير متاح.");
      const value = question.trim();
      if (!value || value.length > 2000) throw new Error("أدخل سؤالًا من حرف إلى ٢٠٠٠ حرف.");
      const reply = await chatAsk.mutateAsync({ agentId: agent.id, question: value });
      const source = agentSourceSummary(reply);
      const summary = [source.title, source.next].join("\n");
      if (!("agent_id" in reply)) return { summary };
      if (reply.agent_id !== id) throw new Error("تعذّر مطابقة الرد مع الوكيل المختار.");
      if (!source.count) return { summary };
      const details = [
        reply.answer !== source.next && reply.answer,
        `عدد المصادر المعتمدة ${source.count}`,
        ...(reply.evidence ?? []).map(item => `• ${item.source_id} · ${item.source_path}`),
        ...(reply.pg_evidence ?? []).map(item => `• مصدر المنشأة ${item.source_id} · الإصدار ${item.version}`),
      ].filter(Boolean).join("\n");
      return { summary, details };
    },
    async audit(id) {
      const mission = chatMissions.find(item => item.id === id);
      if (!mission) throw new Error("المهمة غير متاحة.");
      const check = await chatAudit.mutateAsync({ missionId: mission.id });
      if (check.missionId !== id) throw new Error("تعذّر مطابقة نتيجة الفحص مع المهمة.");
      const complete = check.status === "SOURCE_AUDITED";
      return [
        `فحص مصادر المهمة · ${mission.title}`,
        complete ? "اكتمل فحص المصدر فقط. لم تُنفّذ المهمة." : "توقّف الفحص بسبب نقص ملفات المصدر.",
        complete ? check.nextStep : "استعد الملفات المفقودة ثم أعد الفحص.",
        ...check.evidence.map(item => `• ${item.status === "PRESENT" ? "موجود" : "مفقود"} · ${item.path}`),
        `إيصال الفحص ${check.runId}`,
      ].join("\n");
    },
    async capabilities() {
      const { data, error } = await chatCapabilities.refetch({ throwOnError: true });
      if (error) throw error;
      if (!data) throw new Error("تعذّرت قراءة إعدادات الخدمات.");
      return data.capabilities.map(({ provider, status }) => ({
        provider,
        name: providerNames[provider] ?? provider,
        status: provider === "EliasOps" && status === "CONNECTED" ? "الربط مهيأ" : (capabilityLabels[status] ?? "غير معروف"),
      }));
    },
  };

  const submit = () => {
    const value = question.trim();
    if (!value || askMut.isPending) return;
    askMut.mutate({ question: value, agentId: selectedAgentId === "auto" ? undefined : selectedAgentId });
  };

  return (
    <section className={`owner-agent-console ${shellClassName}`} dir="rtl" aria-label="لوحة إلياس">
      <div className="mx-auto max-w-7xl space-y-3">
        <h1 className="sr-only">
          <Bot className="h-7 w-7 text-cyan-400" />إلياس · وكيل مالك HRB
        </h1>
        <EliasToolsContext.Provider value={chatTools}>
          <EliasOperationsProvider key={user.id}>
            <div id="elias-owner-chat"><OwnerN8nChat /></div>
          </EliasOperationsProvider>
        </EliasToolsContext.Provider>

        <details className="group mx-auto w-full max-w-3xl open:max-w-7xl rounded-2xl border border-slate-800" ref={specialists}>
          <summary className="cursor-pointer px-4 py-3 text-sm text-slate-300 focus-visible:outline-cyan-300">
            أدوات المختصين وتقارير التشغيل
          </summary>
          <div className="owner-specialists space-y-4 p-2 md:p-3">
        {user.tenantId && (
          <aside className="rounded-xl border border-slate-700 px-4 py-2 text-sm leading-6">
            <a className="inline-flex min-h-11 items-center font-semibold text-cyan-300 underline underline-offset-4"
              href="/settings/ai-providers" target="_blank" rel="noopener noreferrer">
              {user.tenantId === "platform" ? "فتح إعدادات Gemini للمالك" : "فتح إعدادات مزوّدي المنشأة"}
            </a>
            <p className="text-slate-300">{user.tenantId === "platform"
              ? "يمكنك طلب اختبار اتصال Gemini من هناك. قد تُحتسب تكلفة الطلب."
              : "اختر «فحص الإعداد» لمراجعة إعداد المزوّد في المنشأة."} هذا الفحص مستقل عن محادثة إلياس ومهام المختصين.</p>
          </aside>
        )}

        {!missionsQ.error && missionsQ.data?.coordinatorAvailable === true && <OwnerCoordinatorStatus />}

        <Card className="border-cyan-900/60 bg-[oklch(0.12_0.02_255)]">
          <CardHeader><CardTitle className="text-base">مهام المختصين</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm leading-6 text-slate-300">اختر مهمة لمراجعة مصادرها أو تجهيز سؤال للمختص. فحص الملفات لا يختبر اتصال Gemini أو ChatGPT ولا ينفّذ المهمة.</p>
            <div className="space-y-2 rounded-xl border border-slate-700 p-3 text-sm leading-6">
              <Button type="button" disabled={!missions.length || pending || !!missionsQ.error}
                onClick={() => void audit()}>{batchMut.isPending ? "جارٍ فحص الملفات…" : "فحص مصادر كل المهام"}</Button>
              {missionsQ.error ? <p role="alert" className="text-amber-200">تعذّر تحميل مهام مَدار. أعد فتح الصفحة للتحقق من جلستك.</p>
                : missionsQ.isLoading ? <p>جارٍ قراءة قائمة المهام…</p>
                : <div role="status">
                    <p>فُحصت {checked.length} من {missions.length} مهمة في هذه الصفحة.</p>
                    {checked.length > 0 && <p>مهام تتوفر جميع ملفاتها · {checked.length - incomplete.length}<br />مهام ينقصها ملف أو أكثر · {incomplete.length}</p>}
                    {incomplete.length > 0 && <p className="text-amber-200">راجع النواقص في {incomplete.map(m => m.title).join("، ")}.</p>}
                  </div>}
              <p className="text-slate-300">الفحص يدوي ويقتصر على وجود الملفات. تُمسح الإيصالات عند مغادرة الصفحة.</p>
              {auditError && <p role="alert" className="text-amber-200">تعذّر تأكيد الإيصالات المطلوبة. أعد الفحص عند استقرار الاتصال.</p>}
            </div>
            <div className="grid items-start gap-2 md:grid-cols-3">
              {missions.map(mission => {
                const selectedMission = selectedMissionId === mission.id ? mission : undefined;
                const receipt = receipts.get(mission.id);
                return (
                  <div key={mission.id} className={`min-w-0 rounded-xl border ${selectedMission ? "border-cyan-500 bg-cyan-500/10" : "border-gray-800"}`}>
                    <button type="button" className="w-full rounded-xl p-3 text-right" aria-pressed={selectedMissionId === mission.id} onClick={() => {
                      setSelectedMissionId(mission.id);
                      selectAgent(mission.agentId);
                      setQuestion(mission.task);
                    }}>
                      <p className="font-bold text-white">{mission.title}</p>
                      <p className="mt-1 text-sm leading-6 text-slate-300">{mission.scope}</p>
                      {receipt && <p className={receipt.missing.length ? "mt-2 text-sm text-amber-200" : "mt-2 text-sm text-cyan-200"}>
                        {receipt.missing.length ? "نقص في ملفات المصدر" : "اكتمل فحص المصدر فقط"}
                      </p>}
                    </button>
                    {selectedMission && (
                      <div className="space-y-2 border-t border-slate-700 p-3 text-sm leading-6">
                        <p>{selectedMission.task}</p>
                        <p><strong>معيار القبول</strong> · {selectedMission.acceptance}</p>
                        {selectedMission.modelBinding === "UNVERIFIED" && <p className="text-amber-300">لم يُتحقق من اتصال محرك هذه المهمة.</p>}
                        <Button type="button" disabled={pending || !!missionsQ.error} onClick={() => void audit(selectedMission)}>فحص مصادر المهمة</Button>
                        {receipt && (
                          <details key={receipt.runId}>
                            <summary className="cursor-pointer py-2 text-cyan-200">إيصال الفحص · {receipt.files - receipt.missing.length} من {receipt.files} ملف متوفر</summary>
                            <time dateTime={receipt.checkedAt}>{new Date(receipt.checkedAt).toLocaleString("ar-SA", { timeZone: "Asia/Riyadh" })} بتوقيت الرياض</time>
                            <p>رقم الإيصال <bdi>{receipt.runId}</bdi></p>
                            {selectedMission.sourcePaths.map(path => <p key={path}>
                              {receipt.missing.includes(path) ? "مفقود" : "موجود"} · <bdi dir="ltr">{path}</bdi>
                            </p>)}
                          </details>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="border-cyan-900/60 bg-[oklch(0.12_0.02_255)]">
          <CardHeader><CardTitle className="text-base">اختيار الوكيل</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <button
              type="button"
              aria-pressed={selectedAgentId === "auto"}
              onClick={() => selectAgent("auto")}
              className={`w-full rounded-xl border p-3 text-right transition ${selectedAgentId === "auto" ? "border-cyan-500 bg-cyan-500/10" : "border-gray-800 bg-black/10"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">توجيه تلقائي من HRB</p>
                  <p className="text-xs text-gray-400">يختار الوكيل بحسب موضوع السؤال والكلمات المفتاحية، مع بقاء المصادر والبوابات إلزامية.</p>
                </div>
                {selectedAgentId === "auto" && <CheckCircle2 className="h-5 w-5 text-cyan-400" />}
              </div>
            </button>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              {agents.map(agent => {
                const meta = AGENT_META[agent.id] ?? { purpose: agent.domain, examples: "", icon: Bot };
                const Icon = meta.icon;
                const selected = selectedAgentId === agent.id;
                return (
                  <button key={agent.id} type="button" aria-pressed={selected} onClick={() => selectAgent(agent.id)}
                    className={`rounded-xl border p-3 text-right transition ${selected ? "border-cyan-500 bg-cyan-500/10" : "border-gray-800 bg-black/10 hover:border-gray-700"}`}>
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <Icon className="h-5 w-5 text-cyan-400" />
                      {selected && <CheckCircle2 className="h-4 w-4 text-green-400" />}
                    </div>
                    <p className="font-bold text-white">{agent.name_ar}</p>
                    <Badge variant="outline" className="mt-1">{({sovereign:"بيانات المنشأة · مقيّد بالدمام",control:"غرفة المحركات",showcase:"الواجهات العامة"} as const)[agent.zone]}</Badge>
                    <p className="mt-1 text-sm leading-6 text-slate-300">{meta.purpose}</p>
                    <p className="mt-2 text-sm leading-6 text-slate-300">{meta.examples}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {agent.source_tags.slice(0, 3).map(tag => <Badge key={tag} variant="outline" className="text-xs">{tag}</Badge>)}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="border-gray-800 bg-[oklch(0.12_0.02_255)]">
          <CardHeader>
            <CardTitle className="text-base">بحث في مصادر {selectedAgent ? selectedAgent.name_ar : "مَدار"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea aria-label="سؤالك للمختص" maxLength={2000} value={question} onChange={event => setQuestion(event.target.value)} placeholder="مثال: ما الذي ينقص المنصة الآن؟ ما حالة Microsoft وGoogle Maps؟" className="min-h-28 bg-black/20" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm leading-6 text-slate-300">البحث يراجع المصادر المعتمدة فقط. للمحادثة، <a className="text-cyan-300 underline" href="#elias-owner-chat">ارجع إلى إلياس</a>.</p>
              <Button onClick={submit} disabled={!question.trim() || askMut.isPending}>
                {askMut.isPending ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Send className="ml-2 h-4 w-4" />}
                البحث في المصادر
              </Button>
            </div>
          </CardContent>
        </Card>

        {(askMut.error || result) && (
          <Card className="border-gray-800 bg-[oklch(0.12_0.02_255)]">
            <CardHeader><CardTitle className="text-base">النتيجة والأدلة</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {askMut.error ? (
                <div className="flex items-start gap-2 text-sm text-red-400"><XCircle className="mt-0.5 h-4 w-4" />تعذّر إكمال البحث. تحقق من الجلسة ثم أعد المحاولة.</div>
              ) : (
                <>
                  <div role="status" className="space-y-2">
                    <p className={summary.count ? "font-bold text-cyan-200" : "font-bold text-amber-200"}>{summary.title}</p>
                    <p className="whitespace-pre-line text-sm leading-6 text-slate-200">{summary.next}</p>
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="outline">{result.agent_name_ar ?? "مَدار"}</Badge>
                      <Badge variant="outline">عدد المصادر {summary.count}</Badge>
                    </div>
                  </div>
                  {priceAudit && <PriceComparison audit={priceAudit} />}
                  <details className="space-y-3 rounded-xl border border-slate-700 px-3 pb-1 text-sm">
                    <summary className="cursor-pointer py-3 text-cyan-200">المقتطفات والمراجع وتفاصيل الفحص</summary>
                    <p>رمز النتيجة <bdi>{result.status}</bdi></p>
                    <pre dir="auto" className="max-w-full whitespace-pre-wrap rounded-xl bg-black/30 p-3 text-sm leading-7 text-gray-200 [overflow-wrap:anywhere]">{result.answer}</pre>
                    {runtime ? (
                      <div className="rounded-xl border border-cyan-900/70 bg-cyan-950/20 p-4">
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <strong className="text-sm text-cyan-100">حالة Runtime الحية — بدون قيم أسرار</strong>
                          <span className="text-[11px] text-gray-500">{runtime.checked_at}</span>
                        </div>
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                          <div className="rounded-lg border border-gray-800 p-3 text-xs">
                            <p className="mb-2 font-semibold">Microsoft Login</p>
                            <div className="flex flex-wrap gap-1"><BoolState value={Boolean(runtime.microsoft_login?.provider_enabled)} /><Badge variant="outline">Personal: {runtime.microsoft_login?.allow_personal_accounts ? "ON" : "OFF"}</Badge><Badge variant="outline">Org: {runtime.microsoft_login?.allow_org_accounts ? "ON" : "OFF"}</Badge></div>
                            <p className="mt-2 text-gray-400">لا ترقية تلقائية إلى Admin.</p>
                          </div>
                          <div className="rounded-lg border border-gray-800 p-3 text-xs">
                            <p className="mb-2 font-semibold">قناة تنفيذ المالك</p>
                            <div className="flex flex-wrap gap-1"><BoolState value={Boolean(runtime.owner_execution?.enabled)} /><Badge variant="outline">{runtime.owner_execution?.state}</Badge></div>
                          </div>
                          <div className="rounded-lg border border-gray-800 p-3 text-xs">
                            <p className="mb-2 font-semibold">Microsoft Actions</p>
                            <BoolState value={Boolean(runtime.action_executors?.microsoft)} />
                            <p className="mt-2 text-gray-400">مستقل عن تسجيل الدخول.</p>
                          </div>
                          <div className="rounded-lg border border-gray-800 p-3 text-xs">
                            <p className="mb-2 font-semibold">Google Maps Server</p>
                            <div className="flex flex-wrap gap-1"><BoolState value={Boolean(runtime.google_maps_server?.enabled)} /><Badge variant="outline">Credential: {runtime.google_maps_server?.credential_configured ? "PRESENT" : "MISSING"}</Badge></div>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {[...(result.evidence ?? []), ...(result.pg_evidence ?? [])].map((item: any) => (
                      <div key={`${item.source_type}-${item.source_id}-${item.sha256}`} className="rounded-xl border border-gray-800 p-3 text-xs">
                        <div className="flex flex-wrap items-center gap-2"><Database className="h-4 w-4 text-cyan-400" /><strong>{item.source_id}</strong><code dir="ltr" className="text-slate-300">{item.sha256}</code></div>
                        <p className="mt-2 text-gray-300">{item.source_path ? <bdi>{item.source_path}</bdi> : <>مصدر المنشأة · الإصدار {item.version}</>}</p>
                        {item.gates?.map((gate: { id: string; detail: string }) => <p key={gate.id} className="mt-2">{gate.detail}</p>)}
                      </div>
                    ))}
                    <p className="pb-2 text-xs leading-5 text-slate-300">يقتصر البحث على مصادر مَدار المصرح بها. تُعرض حالة التشغيل بشكل مستقل عن المقتطفات.</p>
                  </details>
                </>
              )}
            </CardContent>
          </Card>
        )}

        {canOpenRequests && (showRequests || fromSpecialist) ? (
          <div ref={requests} tabIndex={-1} className="scroll-mt-20 text-slate-900">
            <OwnerExecutionWorkspace agentId={fromSpecialist ? selectedAgentId : undefined} />
          </div>
        ) : null}
          </div>
        </details>
      </div>
    </section>
  );
}
