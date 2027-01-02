import { TenantEliasLinks } from "@/components/TenantEliasLinks";
import TenantCommandCard, { TenantCommandReceipt } from "@/components/TenantCommandCard";
import { TENANT_COMMANDS, type CommandPlan, type CommandReceipt, type TenantCommandReply } from "@shared/tenant-commands";
import BusinessRoomReport from "@/components/BusinessRoomReport";
import { advisorHistory, isTenantAgentInvocation } from "@shared/tenant-agent-intent";
import { readMadarServiceStatus } from "@/lib/madarServiceStatus";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Building2,
  Loader2,
  LockKeyhole,
  LayoutDashboard,
  RefreshCw,
  Send,
  ShieldCheck,
  Mic,
  TriangleAlert,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

import { trpc } from "@/lib/trpc";
import PrivateMediaAccess from "@/components/PrivateMediaAccess";
import { privateReferences } from "@/components/tenantMediaTransfer";
import EliasMediaPicker from "@/components/EliasMediaPicker";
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

  const transcript = useRef<HTMLDivElement>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const busy = ask.isPending || checking;
  const admitted = status.data?.admission.allowed === true;
  const separator = draft && !draft.endsWith("\n") ? "\n" : "";
  const remaining = Math.max(0, 1800 - draft.length - separator.length);
  function insertReviewedText(text: string) {
    if (!admitted || busy || !text || text.length > remaining) return;
    setDraft(draft + separator + text);
    inputRef.current?.focus();
  }

  useEffect(() => {
    const log = transcript.current;
    if (log && messages.length) log.scrollTop = log.scrollHeight;
  }, [messages.length, busy]);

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
        label: "حسابك",
        ready: status.data.tenant.active,
        detail: status.data.tenant.active ? "الحساب جاهز للاستخدام" : "يحتاج إكمال التفعيل",
      },
      {
        label: "البيانات المطلوبة",
        ready: status.data.admission.allowed,
        detail: status.data.admission.allowed ? "يمكن متابعة خدمات المؤسسة" : "تحتاج إكمال بيانات التفعيل",
      },
      {
        label: "إلياس",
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
    if (!message || message.length > 1800 || busy) return;

    setNotice(null);
    if (privateReferences(message).onlyReferences) {
      if (!admitted) { setNotice("أكمل اعتماد المنشأة قبل فتح المرفقات."); return; }
      setMessages(current => [...current,
        { role: "user", content: message, localOnly: true },
        { role: "assistant", content: "يمكنك فتح المرفق من رسالتك. لا أقرأ الملف من مرجعه. أضف وصفًا أو نصًا من الملف مع سؤالك.", localOnly: true },
      ]);
      setDraft("");
      return;
    }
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
      setDraft(current => current || message);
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
          <button type="button" onClick={() => navigate("/dashboard")} className="mx-2 min-h-11 px-3 underline">
            لوحة الوصول
          </button>
        </section>
      </main>
    );
  }

  const profile = topGuidance.find(item => item.actionPath === "/onboarding");
  return (
    <section aria-label="محادثة إلياس" dir="rtl" className="mx-auto w-full max-w-4xl space-y-4 p-2 text-slate-950 sm:p-5">
      <section className="min-w-0 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-blue-600 text-white">
              <Bot aria-hidden className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-black">إلياس</h2>
              <p className="truncate text-xs text-slate-600" title={tenantName}>{tenantName}</p>
            </div>
          </div>
          <button type="button" onClick={() => navigate("/dashboard")}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-bold hover:bg-slate-50">
            <LayoutDashboard className="size-4" aria-hidden />
            لوحة الوصول
          </button>
        </header>

        <div ref={transcript} role="log" aria-label="رسائل المحادثة" aria-live="polite"
          className="max-h-[48dvh] space-y-3 overflow-y-auto bg-slate-50 p-4 sm:p-6">
          {messages.length === 0 ? (
            <div className="mx-auto grid min-h-36 max-w-md place-content-center gap-2 text-center sm:min-h-60">
              <h3 className="text-xl font-black sm:text-2xl">كيف أساعدك اليوم؟</h3>
              <p className="text-sm leading-6 text-slate-600">
                أنا إلياس، المتحدث الرسمي لمَدار الأعمال. اسألني عن تهيئة حسابك أو اختر إجراءً من خدماتك.
              </p>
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
                  <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{message.receipt?null:message.content}</div>
                  {admitted && message.role === "user" && privateReferences(message.content).refs.map(ref =>
                    <PrivateMediaAccess key={ref} reference={ref} />)}
                  {message.role === "user" && <TenantEliasLinks question={message.content} />}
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

        <div className="space-y-3 p-3 sm:p-4">
          {profile && (
            <button type="button" onClick={() => navigate("/onboarding")}
              className="min-h-11 rounded-xl bg-blue-50 px-3 text-sm font-bold text-blue-900">
              {profile.actionLabel || "إكمال بيانات المؤسسة"}
            </button>
          )}
          {!admitted ? (
            <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-950">
              اسأل عن تجهيز حسابك، أو استخدم زر + لتعديل الصور وحفظها على جهازك. رفع الملفات وبيانات المنشآت يتطلب الاعتماد.
              <button type="button" className="mr-2 font-bold underline" onClick={() => navigate("/activation#data-admission")}>
                متابعة التفعيل
              </button>
            </div>
          ) : (
            <p className="text-xs leading-5 text-slate-600">
              {canUseExternalAi
                ? "قد يُرسل نص سؤالك إلى مزوّد الذكاء وفق موافقتك."
                : "إلياس يعمل الآن داخل مَدار. المعالجة الخارجية غير متاحة."}
              <button type="button" className="mr-2 font-bold text-blue-700 underline" onClick={() => navigate("/privacy")}>
                الخصوصية
              </button>
            </p>
          )}
          {notice && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{notice}</p>}
          <div className="flex min-w-0 items-end gap-2">
            <EliasMediaPicker remaining={remaining} disabled={busy} admitted={admitted}
              storageReady={status.data?.privateMediaReady === true} onInsert={insertReviewedText} />
            <form onSubmit={submit} className="flex min-w-0 flex-1 items-end gap-2">
              <textarea ref={inputRef} value={draft} onChange={event => setDraft(event.target.value)}
                rows={2} maxLength={1800} disabled={busy} aria-label="رسالتك إلى إلياس"
                placeholder="اسأل إلياس…"
                className="min-h-12 min-w-0 flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100" />
              <button type="submit" disabled={!draft.trim() || busy || draft.length > 1800}
                className="grid size-12 shrink-0 place-items-center rounded-xl bg-blue-600 text-white disabled:bg-slate-300" aria-label="إرسال">
                <Send aria-hidden className="size-5 -scale-x-100" />
              </button>
            </form>
          </div>
          <p className="text-xs leading-5 text-slate-500">لا تشارك كلمة مرور أو رمز تحقق. راجع نص الرسالة قبل إرسالها.</p>
          {admitted && (
            <details>
              <summary className="cursor-pointer py-2 text-sm font-bold text-slate-700">
                <Mic aria-hidden className="ml-1 inline size-4" /> التحويل الصوتي إلى نص
              </summary>
              <p className="mb-2 text-xs leading-5 text-slate-600">
                عند بدء التسجيل يُحفظ الصوت ويُعالج خارجيًا وفق موافقتك. راجع النص قبل الإرسال.
              </p>
              <VoiceRecorder sessionId="tenant-advisor" onTranscript={text => {
                if (text.length > remaining || busy) setNotice("تعذّر إدراج التسجيل. راجع طول المسودة ثم أعد المحاولة.");
                else insertReviewedText(text);
              }} />
            </details>
          )}
          {admitted && (
            <details className="rounded-xl border border-slate-200 px-3">
              <summary className="cursor-pointer py-3 text-sm font-bold">الخدمات والوكلاء وسجل العمليات</summary>
              {admitted && status.data.team?.available && (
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
              <div className="mb-3 flex flex-wrap gap-2" aria-label="أوامر التنفيذ المتاحة">{admitted && TENANT_COMMANDS.filter(command=>commandOptions.data?.available.includes(command.id)).map(command=><button key={command.id} type="button" disabled={busy || !!draft.trim()} className="rounded-lg border px-3 py-2 text-xs" onClick={()=>setDraft(command.label)}>{command.label}</button>)}</div>
              {admitted&&commandHistory.data&&commandHistory.data.length>0&&<details className="mb-3 rounded-xl border p-3"><summary>آخر عملياتك المحفوظة ({commandHistory.data.length})</summary><div className="max-h-96 overflow-y-auto">{commandHistory.data.map(receipt=><TenantCommandReceipt key={receipt.actionId} receipt={receipt}/>)}</div></details>}
            </details>
          )}
        </div>
      </section>

      <details className="rounded-2xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer font-bold">حالة الحساب وخطوات التجهيز</summary>
        <button type="button" onClick={() => void status.refetch()} disabled={status.isFetching}
          className="my-2 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-blue-700">
          <RefreshCw className={`h-4 w-4 ${status.isFetching ? "animate-spin" : ""}`} />
          تحديث الحالة
        </button>
        <div className="grid gap-3 sm:grid-cols-3">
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
        </div>
        <div className="mt-4 space-y-3">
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
      </details>
      {admitted && (
        <details className="rounded-2xl border border-slate-200 bg-white p-4" onToggle={event => setReportOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer font-bold">تقرير أعمال المؤسسة</summary>
          {reportOpen && <BusinessRoomReport enabled={admitted} />}
        </details>
      )}
    </section>
  );
}
