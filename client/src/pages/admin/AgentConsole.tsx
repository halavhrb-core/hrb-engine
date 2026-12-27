import OwnerCoordinatorStatus from "@/components/OwnerCoordinatorStatus";
import OwnerN8nChat from "@/components/OwnerN8nChat";
import { useMemo, useState } from "react";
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
  const [lastSubmittedTask, setLastSubmittedTask] = useState("");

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
    setLastSubmittedTask("");
    setSelectedAgentId(id);
  };
  const [selectedMissionId, setSelectedMissionId] = useState("homepage");
  const missionsQ = trpc.sourceAgent.missions.useQuery(undefined, { enabled: canUseOwnerConsole, retry: false });
  const auditMut = trpc.sourceAgent.runMissionAudit.useMutation();
  const selectedMission = missionsQ.data?.missions.find(mission => mission.id === selectedMissionId);

  // Keep the private agent registry intact. Only select cards for this console.
  const agents = useMemo(() => (agentsQ.data?.agents ?? []).filter(agent =>
    !/^(?:agriculture(?:-|$)|showcase-(?:hosting|publishing)$|office(?:-|$))/.test(agent.id)
  ), [agentsQ.data?.agents]);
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
  const runtime = result?.runtime_status as any;
  const shellClassName = embedded
    ? "rounded-2xl border border-slate-800 bg-[oklch(0.09_0.025_255)] p-4 text-white md:p-6"
    : "min-h-screen bg-[oklch(0.09_0.025_255)] p-4 text-white md:p-6";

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

  const submit = () => {
    const value = question.trim();
    if (!value || askMut.isPending) return;
    setLastSubmittedTask(value);
    askMut.mutate({ question: value, agentId: selectedAgentId === "auto" ? undefined : selectedAgentId });
  };

  return (
    <main className={shellClassName} dir="rtl">
      <div className="mx-auto max-w-7xl space-y-5">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Bot className="h-7 w-7 text-cyan-400" />إلياس · وكيل مالك HRB
        </h1>
        <OwnerN8nChat />

        <details className="group rounded-2xl border border-slate-800">
          <summary className="cursor-pointer px-4 py-3 text-sm text-slate-300 focus-visible:outline-cyan-300">
            أدوات المختصين وتقارير التشغيل
          </summary>
          <div className="space-y-5 p-3">
        <OwnerCoordinatorStatus />

        <Card className="border-cyan-900/60 bg-[oklch(0.12_0.02_255)]">
          <CardHeader><CardTitle className="text-base">مهام الاختصاص</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs leading-6 text-gray-400">المهام موزعة على الاختصاصات. ارتباط محركات Gemini وChatGPT غير مختبر؛ فحص المصدر لا يشغّل نموذجاً ولا يثبت اكتمال الخدمة.</p>
            <div className="grid gap-2 md:grid-cols-3">
              {(missionsQ.data?.missions ?? []).map(mission => (
                <button key={mission.id} type="button" onClick={() => {
                  auditMut.reset();
                  setSelectedMissionId(mission.id);
                  selectAgent(mission.agentId);
                  setQuestion(mission.task);
                }} className={`rounded-xl border p-3 text-right ${selectedMissionId === mission.id ? "border-cyan-500 bg-cyan-500/10" : "border-gray-800"}`}>
                  <p className="text-sm font-bold">{mission.title}</p>
                  <p className="mt-1 text-xs leading-5 text-gray-400">{mission.scope}</p>
                  <p className="mt-2 text-xs text-amber-300">المحرك: غير مختبر</p>
                </button>
              ))}
            </div>
            {selectedMission && (
              <div className="rounded-xl border border-gray-800 p-3 text-xs leading-6">
                <p><strong>المهمة:</strong> {selectedMission.task}</p>
                <p><strong>معيار القبول:</strong> {selectedMission.acceptance}</p>
                <Button className="mt-3" disabled={auditMut.isPending} onClick={() => auditMut.mutate({ missionId: selectedMission.id })}>فحص مصادر المهمة</Button>
              </div>
            )}
            {missionsQ.error && <p className="text-sm text-red-400">{missionsQ.error.message}</p>}
            {auditMut.error && <p className="text-sm text-red-400">{auditMut.error.message}</p>}
            {auditMut.data && auditMut.data.missionId === selectedMissionId && (
              <div className="rounded-xl bg-black/20 p-3 text-xs leading-6">
                <p className="font-bold">{auditMut.data.status === "SOURCE_AUDITED" ? "اكتمل فحص المصدر فقط" : "نقص في ملفات المصدر"}</p>
                <p>المهمة: {auditMut.data.missionId}</p>
                <p>{auditMut.data.checkedAt} — إيصال {auditMut.data.runId}</p>
                <p>{auditMut.data.nextStep}</p>
                {auditMut.data.evidence.map(item => <p key={item.path}><code>{item.path}</code> — {item.status === "PRESENT" ? "موجود" : "مفقود"}</p>)}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-cyan-900/60 bg-[oklch(0.12_0.02_255)]">
          <CardHeader><CardTitle className="text-base">اختيار الوكيل</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <button
              type="button"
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
                  <button key={agent.id} type="button" onClick={() => selectAgent(agent.id)}
                    className={`rounded-xl border p-3 text-right transition ${selected ? "border-cyan-500 bg-cyan-500/10" : "border-gray-800 bg-black/10 hover:border-gray-700"}`}>
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <Icon className="h-5 w-5 text-cyan-400" />
                      {selected && <CheckCircle2 className="h-4 w-4 text-green-400" />}
                    </div>
                    <p className="text-sm font-bold">{agent.name_ar}</p>
                    <Badge variant="outline" className="mt-1">{({sovereign:"الدمام · بيانات المنشأة",control:"غرفة المحركات",showcase:"الواجهات العامة"} as const)[agent.zone]}</Badge>
                    <p className="mt-1 text-xs leading-5 text-gray-400">{meta.purpose}</p>
                    <p className="mt-2 text-[11px] leading-5 text-gray-500">{meta.examples}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {agent.source_tags.slice(0, 3).map(tag => <Badge key={tag} variant="outline" className="text-[10px]">{tag}</Badge>)}
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="border-gray-800 bg-[oklch(0.12_0.02_255)]">
          <CardHeader>
            <CardTitle className="text-base">اسأل {selectedAgent ? selectedAgent.name_ar : "HRB"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea value={question} onChange={event => setQuestion(event.target.value)} placeholder="مثال: ما الذي ينقص المنصة الآن؟ ما حالة Microsoft وGoogle Maps؟" className="min-h-28 bg-black/20" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1 text-[11px] text-gray-400">
                {['G1 الإدخال','G2 الحداثة','G3 السلطة','G4 الاتساق','G5 الملاءمة'].map(g => <Badge key={g} variant="outline">{g}</Badge>)}
              </div>
              <Button onClick={submit} disabled={!question.trim() || askMut.isPending}>
                {askMut.isPending ? <Loader2 className="ml-2 h-4 w-4 animate-spin" /> : <Send className="ml-2 h-4 w-4" />}
                إرسال للوكيل
              </Button>
            </div>
          </CardContent>
        </Card>

        {(askMut.error || result) && (
          <Card className="border-gray-800 bg-[oklch(0.12_0.02_255)]">
            <CardHeader><CardTitle className="text-base">النتيجة والأدلة</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {askMut.error ? (
                <div className="flex items-start gap-2 text-sm text-red-400"><XCircle className="mt-0.5 h-4 w-4" />{askMut.error.message}</div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{result.agent_name_ar ?? result.agent_id ?? "HRB"}</Badge>
                    <Badge className={result.status === "ANSWERABLE" ? "bg-green-700" : "bg-amber-700"}>{result.status}</Badge>
                    <Badge variant="outline">مصادر: {(result.evidence?.length ?? 0) + (result.pg_evidence?.length ?? 0)}</Badge>
                  </div>
                  <pre className="whitespace-pre-wrap rounded-xl bg-black/30 p-4 text-sm leading-7 text-gray-200">{result.answer}</pre>
                  {priceAudit && <PriceComparison audit={priceAudit} />}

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

                  {(result.evidence ?? []).map((item: any) => (
                    <div key={`${item.source_id}-${item.sha256}`} className="rounded-xl border border-gray-800 p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2"><Database className="h-4 w-4 text-cyan-400" /><strong>{item.source_id}</strong><code className="text-gray-500">{String(item.sha256).slice(0, 16)}…</code></div>
                      <p className="mt-2 text-gray-400">{item.source_path}</p>
                    </div>
                  ))}
                  <p className="text-xs text-gray-500">الويب العام ومعرفة النموذج العامة غير مستخدمين في مسار الأدلة. حالة Runtime المعروضة منفصلة عن مقتطفات المصادر ولا تتضمن أسرارًا.</p>
                </>
              )}
            </CardContent>
          </Card>
        )}

        {result && !result.price_audit && !askMut.error ? (
          <div className="text-slate-900">
            <OwnerExecutionWorkspace prefillTask={lastSubmittedTask} agentId={selectedAgentId} />
          </div>
        ) : null}
          </div>
        </details>
      </div>
    </main>
  );
}
