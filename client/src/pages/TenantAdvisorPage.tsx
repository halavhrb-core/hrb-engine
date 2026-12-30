import TenantCommandCard, { TenantCommandReceipt } from "@/components/TenantCommandCard";
import { TENANT_COMMANDS, type CommandPlan, type CommandReceipt, type TenantCommandReply } from "@shared/tenant-commands";
import BusinessRoomReport from "@/components/BusinessRoomReport";
import { advisorHistory, isTenantAgentInvocation } from "@shared/tenant-agent-intent";
import { readMadarServiceStatus } from "@/lib/madarServiceStatus";
import { FormEvent, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Building2,
  Loader2,
  LockKeyhole,
  MessageSquareText,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

import { trpc } from "@/lib/trpc";
import VoiceRecorder from "@/components/VoiceRecorder";

type Message = {
  role: "user" | "assistant";
  content: string;
  command?: CommandPlan;
  receipt?: CommandReceipt;
  localOnly?: boolean;
  advisorQuestion?: string;
  approvalDraft?: boolean;
};

const teamPrompts = [
  ["المحرّك الذكي", "وكيل المحرك الذكي، "],
  ["صيانة مَدار", "مسؤول الصيانة، افحص جاهزية مَدار"],
  ["صيانة الأجهزة", "مسؤول الصيانة، عطل جهاز "],
  ["طلب فني", "مسؤول الاستدعاءات، جهّز طلب استدعاء فني "],
] as const;

const priorityClasses: Record<string, string> = {
  critical: "border-red-200 bg-red-50",
  high: "border-amber-200 bg-amber-50",
  normal: "border-slate-200 bg-white",
};

function messageFromError(error: unknown) {
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message?: unknown }).message ?? "تعذر إكمال الطلب");
  }
  return "تعذر إكمال الطلب";
}

export default function TenantAdvisorPage() {
  const navigate = useNavigate();
  const status = trpc.tenantAdvisor.status.useQuery(undefined, {
    retry: 1,
    // Focus, reconnect, explicit refresh and completed requests keep this
    // current without waking the database every 20 seconds on an idle page.
    refetchInterval: false,
    refetchOnWindowFocus: true,
  });
  const ask = trpc.tenantAdvisor.ask.useMutation();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [checking, setChecking] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const canUseExternalAi = status.data?.ai.canUseAdvisor === true;
  const commandOptions = trpc.tenantAdvisor.commandOptions.useQuery(undefined,{enabled:status.data?.admission.allowed===true,retry:1});
  const commandHistory = trpc.tenantAdvisor.commandHistory.useQuery(undefined,{enabled:status.data?.admission.allowed===true,retry:1});
  function acceptCommandResult(result:TenantCommandReply){
    setMessages(current=>[...current,{role:"assistant",content:result.response,command:result.command,receipt:result.receipt}]);
    refreshAdvisor(result);
  }
  function refreshAdvisor(result: TenantCommandReply) {
    void status.refetch();
    if (status.data?.admission.allowed === true && result.receipt) {
      void commandHistory.refetch();
      void commandOptions.refetch();
    }
  }
  const tenantName = status.data?.tenant.name ?? "مؤسستك";
  const topGuidance = status.data?.guidance ?? [];

  const readiness = useMemo(() => {
    if (!status.data) return [];
    return [
      {
        label: "المؤسسة",
        ready: status.data.tenant.active,
        detail: status.data.tenant.active ? "الحساب جاهز للاستخدام" : "يحتاج إكمال التفعيل",
      },
      {
        label: "البيانات المطلوبة",
        ready: status.data.admission.allowed,
        detail: status.data.admission.allowed ? "يمكن متابعة خدمات المؤسسة" : "تحتاج إكمال بيانات التفعيل",
      },
      {
        label: "وكيل HRB",
        ready: true,
        detail: status.data.ai.canUseAdvisor
          ? "استشارة وأوامر محددة حسب الصلاحيات"
          : "أوامر داخلية محددة حسب الصلاحيات",
      },
    ];
  }, [status.data]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || ask.isPending || checking) return;

    setNotice(null);
    const localOnly = isTenantAgentInvocation(message);
    const history = localOnly || !canUseExternalAi ? [] : advisorHistory(messages.filter(turn => !turn.localOnly));
    setMessages((current) => [...current, { role: "user", content: message, localOnly }]);
    setDraft("");

    try {
      const result:TenantCommandReply = await ask.mutateAsync({ message, history, requestId:crypto.randomUUID() });
      let content = result.response;
      if (localOnly && result.status === "PLATFORM_CHECK") {
        setChecking(true);
        try {
          content += "\n\n" + await readMadarServiceStatus();
        } finally {
          setChecking(false);
        }
      }
      setMessages((current) => [
        ...current,
        { role: "assistant", content, localOnly, approvalDraft: localOnly && result.status === "DRAFT_FOR_APPROVAL",
          advisorQuestion: !localOnly && canUseExternalAi && result.status === "READY" && result.provider === "HRB AI"
            ? message : undefined,
          command:result.command, receipt:result.receipt },
      ]);
      refreshAdvisor(result);
    } catch (error) {
      setNotice(messageFromError(error));
    }
  }

  if (status.isLoading) {
    return (
      <main className="flex min-h-[420px] items-center justify-center" dir="rtl">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </main>
    );
  }

  if (status.isError || !status.data) {
    return (
      <main className="p-4 md:p-8" dir="rtl">
        <section className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <TriangleAlert className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="mt-3 font-black text-red-950">تعذر تحميل حالة المؤسسة</h1>
          <button
            type="button"
            onClick={() => void status.refetch()}
            className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white"
          >
            إعادة المحاولة
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="overflow-hidden rounded-3xl bg-slate-950 p-6 text-white shadow-sm md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="max-w-3xl">
              <div className="flex items-center gap-2 text-sm font-bold text-blue-300">
                <Sparkles className="h-4 w-4" />
                HRB — غرفة قيادة الأعمال الذكية
              </div>
              <h1 className="mt-2 text-2xl font-black md:text-3xl">{tenantName}</h1>
              <p className="mt-3 text-sm leading-7 text-slate-200">
                هذه مساحة عمل خاصة بالمؤسسة وليست دردشة عامة. HRB يراقب حالة التفعيل
                والتصوير والإعداد ويعرض الخطوة المطلوبة تلقائياً، ثم يستخدم الذكاء
                الاصطناعي فقط داخل نطاق تشغيل المؤسسة.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void status.refetch()}
              disabled={status.isFetching}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-4 py-2 text-sm font-bold hover:bg-white/10 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${status.isFetching ? "animate-spin" : ""}`} />
              تحديث الحالة
            </button>
          </div>
        </header>

        <BusinessRoomReport enabled={status.data.admission.allowed} />

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {readiness.map((item) => (
            <article key={item.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start gap-3">
                {item.ready ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                ) : (
                  <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                )}
                <div>
                  <p className="font-black text-slate-950">{item.label}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-600">{item.detail}</p>
                </div>
              </div>
            </article>
          ))}
        </section>

        <section className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
          <div className="space-y-4">
            <div>
              <h2 className="text-xl font-black text-slate-950">ما الذي تحتاجه مؤسستك الآن؟</h2>
              <p className="mt-1 text-sm text-slate-600">
                يعرض وكيل HRB الخطوات القابلة للتنفيذ فعلياً حسب حالة مؤسستك.
              </p>
            </div>

            {topGuidance.map((item) => (
              <article
                key={item.code}
                className={`rounded-2xl border p-5 shadow-sm ${priorityClasses[item.priority] ?? priorityClasses.normal}`}
              >
                <div className="flex items-start gap-3">
                  {item.priority === "critical" ? (
                    <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                  ) : item.code.includes("CAPTURE") || item.code.includes("VISION") ? (
                    <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
                  ) : (
                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-slate-600" />
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="font-black text-slate-950">{item.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-700">{item.detail}</p>
                    {item.actionPath && item.actionLabel ? (
                      <button
                        type="button"
                        onClick={() => navigate(item.actionPath!)}
                        className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-950 px-4 py-2 text-xs font-bold text-white"
                      >
                        {item.actionLabel}
                        <ArrowLeft className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}

       </div>

          <section className="flex min-h-[620px] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <header className="border-b border-slate-200 p-5">
              <div className="flex items-start gap-3">
                <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-blue-50">
                  <Bot className="h-6 w-6 text-blue-700" />
                </div>
                <div>
                  <h2 className="font-black text-slate-950">وكيل تنفيذ {tenantName}</h2>
                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    أسئلة تشغيلية فقط. لا يطلب كلمات مرور أو رموز تحقق أو مفاتيح سرية.
                  </p>
                </div>
              </div>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto p-4 md:p-5">
              {messages.length === 0 ? (
                <div className="grid min-h-[360px] place-items-center text-center">
                  <div className="max-w-sm">
                    <MessageSquareText className="mx-auto h-10 w-10 text-slate-300" />
                    <p className="mt-4 font-black text-slate-800">ابدأ بسؤال عملي</p>
                    <p className="mt-2 text-sm leading-6 text-slate-500">
                      مثال: ما أول خطوة أحتاجها اليوم؟ أو ما الخدمة المناسبة لمؤسستي الآن؟
                    </p>
                  </div>
                </div>
              ) : (
                messages.map((message, index) => (
                  <div
                    key={`${message.role}-${index}`}
                    className={`w-full rounded-2xl px-4 py-3 text-sm leading-7 ${
                      message.role === "user"
                        ? "mr-auto bg-blue-600 text-white"
                        : "ml-auto border border-slate-200 bg-slate-50 text-slate-800"
                    }`}
                  >
                    {message.approvalDraft && (
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-lg bg-amber-100 px-3 py-1 text-xs font-bold text-amber-950">للمراجعة فقط · لم يُرسل للفني</span>
                        <button type="button" className="rounded-lg border bg-white px-3 py-1 text-xs font-bold"
                          onClick={async event => {
                            const button = event.currentTarget;
                            try {
                              await navigator.clipboard.writeText(message.content);
                              button.textContent = "نُسخت المسودة";
                            } catch {
                              setNotice("تعذّر النسخ التلقائي. يمكنك تحديد نص المسودة ونسخه يدويًا.");
                            }
                          }}>نسخ المسودة</button>
                      </div>
                    )}
                    <div className="whitespace-pre-wrap">{message.receipt?null:message.content}</div>
                    {message.command&&<TenantCommandCard plan={message.command} onResult={acceptCommandResult}/>}
                    {message.receipt&&<TenantCommandReceipt receipt={message.receipt}/>}
                  </div>
                ))
              )}
              {ask.isPending || checking ? (
                <div className="ml-auto inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  معالجة الطلب والتحقق من نتيجته…
                </div>
              ) : null}
            </div>

            <div className="border-t border-slate-200 p-4">
              {status.data.team?.available && (
                <fieldset className="mb-4 rounded-xl border border-blue-100 bg-blue-50/60 p-3">
                  <legend className="px-1 text-sm font-bold text-blue-950">وكلاء المنشأة</legend>
                  <div className="flex flex-wrap gap-2">
                    {teamPrompts.slice(0, status.data.team.equipment ? 4 : 2).map(([label, prompt]) => (
                      <button type="button" key={label}
                        className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-bold text-blue-900 hover:bg-blue-100 disabled:opacity-50"
                        disabled={ask.isPending || checking || (!!draft.trim() && !teamPrompts.some(([, value]) => value === draft))}
                        onClick={() => { setDraft(prompt); inputRef.current?.focus(); }}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs leading-5 text-slate-600">
                    اختر المسار وأكمل وصف العطل دون أسماء أو بيانات دخول.{" "}
                    {status.data.team.equipment ? "طلب الفني مسودة للمراجعة ولا يُرسل تلقائيًا." : "صيانة الأجهزة تتطلب حزمة الصيانة وصلاحية المخزون."}
                  </p>
                </fieldset>
              )}
              <div className="mb-3 flex flex-wrap gap-2" aria-label="أوامر التنفيذ المتاحة">{TENANT_COMMANDS.filter(command=>commandOptions.data?.available.includes(command.id)).map(command=><button key={command.id} type="button" disabled={ask.isPending || checking} className="rounded-lg border px-3 py-2 text-xs" onClick={()=>setDraft(command.label)}>{command.label}</button>)}</div>
              {commandHistory.data&&commandHistory.data.length>0&&<details className="mb-3 rounded-xl border p-3"><summary>آخر عملياتك المحفوظة ({commandHistory.data.length})</summary><div className="max-h-96 overflow-y-auto">{commandHistory.data.map(receipt=><TenantCommandReceipt key={receipt.actionId} receipt={receipt}/>)}</div></details>}
              {!canUseExternalAi ? (
                <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                  المستشار يعمل الآن بالوضع الداخلي من بيانات HRB. التحليل الخارجي المتقدم يبقى مقفلاً حتى اكتمال بوابة البيانات والموافقة.
                  <button
                    type="button"
                    onClick={() => navigate(status.data?.admission.allowed ? "/privacy" : "/activation#data-admission")}
                    className="mr-2 font-black underline"
                  >
                    عرض حالة التفعيل
                  </button>
                </div>
              ) : null}

              {notice ? (
                <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs leading-5 text-red-800">
                  {notice}
                </div>
              ) : null}

              <div className="mb-3">
                <VoiceRecorder
                  sessionId="tenant-advisor"
                  onTranscript={(text) => setDraft(text)}
                />
                <p className="mt-2 text-xs leading-5 text-slate-500">
                  يمكنك التحدث بدلاً من الكتابة؛ بعد تحويل الصوت إلى نص راجعه ثم اضغط إرسال.
                </p>
              </div>

              <form onSubmit={submit} className="flex gap-2">
                <textarea
                  ref={inputRef}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  rows={2}
                  maxLength={1800}
                  disabled={ask.isPending || checking}
                  placeholder="اكتب طلبًا: أضف صنف، أنشئ مستودع، اربط بث الهاتف…"
                  className="min-h-12 flex-1 resize-none rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-blue-500 disabled:bg-slate-100"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || ask.isPending || checking}
                  className="grid min-w-12 place-items-center rounded-xl bg-blue-600 text-white disabled:cursor-not-allowed disabled:opacity-40"
                  aria-label="إرسال"
                >
                  <Send className="h-5 w-5" />
                </button>
              </form>
            </div>
          </section>
        </section>
      </div>
    </main>
  );
}
