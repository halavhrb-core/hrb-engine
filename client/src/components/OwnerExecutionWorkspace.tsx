import { useEffect, useState } from "react";
import { Bot, CheckCircle2, Clock3, FileWarning, Loader2, Play, RefreshCw, ShieldCheck, Send } from "lucide-react";
import { trpc } from "@/lib/trpc";

const tone: Record<string, string> = {
  EXECUTION_READY: "bg-emerald-100 text-emerald-800 border-emerald-200",
  CONNECTED: "bg-blue-100 text-blue-800 border-blue-200",
  READ_ONLY: "bg-sky-100 text-sky-800 border-sky-200",
  AUTH_REQUIRED: "bg-amber-100 text-amber-800 border-amber-200",
  UNAVAILABLE: "bg-slate-100 text-slate-700 border-slate-200",
  SUCCEEDED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  FAILED: "bg-rose-100 text-rose-800 border-rose-200",
  BLOCKED: "bg-amber-100 text-amber-800 border-amber-200",
  QUEUED: "bg-sky-100 text-sky-800 border-sky-200",
  AWAITING_APPROVAL: "bg-violet-100 text-violet-800 border-violet-200",
  RUNNING: "bg-blue-100 text-blue-800 border-blue-200",
  RETRYING: "bg-orange-100 text-orange-800 border-orange-200",
};

function Status({ value }: { value: string }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone[value] ?? tone.UNAVAILABLE}`}>{value}</span>;
}

export default function OwnerExecutionWorkspace({ prefillTask = "", agentId }: { prefillTask?: string; agentId?: string }) {
  const [task, setTask] = useState("");
  const [operationClass, setOperationClass] = useState<"READ_ONLY" | "EXECUTION">("READ_ONLY");
  const capabilities = trpc.ownerExecution.capabilities.useQuery(undefined, { retry: false });
  const recent = trpc.ownerExecution.recent.useQuery(undefined, { retry: false });
  const submit = trpc.ownerExecution.submit.useMutation({ onSuccess: () => { setTask(""); void recent.refetch(); } });
  const dispatch = trpc.ownerExecution.dispatchReadOnly.useMutation({ onSuccess: () => void recent.refetch() });
  const approve = trpc.ownerExecution.approveAndDispatch.useMutation({ onSuccess: () => void recent.refetch() });
  const retry = trpc.ownerExecution.retry.useMutation({ onSuccess: () => void recent.refetch() });
  const pending = submit.isPending || dispatch.isPending || approve.isPending || retry.isPending;
  const n8nCapability = capabilities.data?.capabilities.find(item => item.provider === "n8n");
  const executionChannelReady = n8nCapability?.status === "EXECUTION_READY";
  const normalizedAgentId = agentId && agentId !== "auto" ? agentId : undefined;

  useEffect(() => {
    const value = prefillTask.trim();
    if (value) setTask(value.slice(0, 2000));
  }, [prefillTask]);

  const submitBoundRequest = () => {
    const prefix = normalizedAgentId ? `[HRB_AGENT:${normalizedAgentId}]\n` : "";
    const outboundTask = `${prefix}${task.trim()}`.slice(0, 2000);
    submit.mutate({ task: outboundTask, operationClass });
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-600 p-2.5 text-white"><Bot className="h-5 w-5" /></div>
          <div>
            <h2 className="font-bold text-slate-900">مساحة تنفيذ المالك</h2>
            <p className="text-xs text-slate-500">التخطيط في الواجهة، والقرار في سياسة HRB، والتنفيذ عبر قناة خادمية مثبتة فقط.</p>
            <p className="mt-1 text-xs font-semibold text-indigo-700">{normalizedAgentId ? `الوكيل المرتبط: ${normalizedAgentId}` : "التوجيه: تلقائي من HRB"}</p>
          </div>
        </div>
        <button type="button" onClick={() => { void capabilities.refetch(); void recent.refetch(); }} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <RefreshCw className={`h-4 w-4 ${capabilities.isFetching || recent.isFetching ? "animate-spin" : ""}`} /> تحديث الحالة
        </button>
      </header>

      <div className="space-y-5 p-5">
        {capabilities.isError ? <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{capabilities.error.message}</div> : null}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {(capabilities.data?.capabilities ?? []).map((item) => (
            <div key={item.provider} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between gap-2"><strong className="text-sm text-slate-900">{item.provider}</strong><Status value={item.status} /></div>
              <p className="mt-2 text-xs leading-5 text-slate-600">{item.detail}</p>
            </div>
          ))}
        </div>

        {!executionChannelReady ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            قناة التنفيذ الخارجي ليست E2E جاهزة الآن. يمكنك تسجيل الطلبات والموافقات، لكن HRB لن يرسل أي تنفيذ حتى تعود القناة بحالة EXECUTION_READY مثبتة.
          </div>
        ) : null}

        <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-indigo-950"><ShieldCheck className="h-4 w-4" />طلب تنفيذ موثق</div>
          <textarea value={task} onChange={(event) => setTask(event.target.value)} maxLength={2000} placeholder="اكتب مهمة تشغيلية منزوعة البيانات الشخصية؛ مثلاً: افحص سبب بوابة النشر الحالية وأعد الإيصال." className="min-h-24 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none ring-indigo-500 focus:ring-2" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm text-slate-700">نوع الطلب
              <select value={operationClass} onChange={(event) => setOperationClass(event.target.value as "READ_ONLY" | "EXECUTION")} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="READ_ONLY">فحص قراءة فقط</option>
                <option value="EXECUTION">تنفيذ يتطلب موافقة</option>
              </select>
            </label>
            <button type="button" disabled={!task.trim() || pending} onClick={submitBoundRequest} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
              {submit.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} تسجيل الطلب
            </button>
          </div>
          {submit.error ? <p className="mt-3 text-sm text-rose-700">{submit.error.message}</p> : null}
        </div>

        <div>
          <div className="mb-3 flex items-center gap-2"><Clock3 className="h-4 w-4 text-slate-500" /><h3 className="text-sm font-bold text-slate-900">إيصالات التنفيذ الحديثة</h3></div>
          {recent.isLoading ? <div className="py-4 text-sm text-slate-500">جارٍ تحميل الإيصالات…</div> : null}
          {recent.isError ? <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{recent.error.message}</div> : null}
          {!recent.isLoading && !recent.isError && (recent.data?.receipts.length ?? 0) === 0 ? <div className="rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-500">لا توجد طلبات تنفيذ مسجلة لهذا المالك بعد.</div> : null}
          <div className="space-y-2">
            {(recent.data?.receipts ?? []).map((receipt) => (
              <article key={receipt.request_id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Status value={receipt.status} /><span className="font-mono text-xs text-slate-500">{receipt.request_id}</span></div><span className="text-xs text-slate-500">{receipt.operation_class} · {receipt.executor}</span></div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600"><span>محاولات: {receipt.attempts}/{receipt.max_attempts}</span><span>الاسترداد: {receipt.recovery_status}</span>{receipt.error_code ? <span className="text-rose-700">{receipt.error_code}</span> : null}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {receipt.status === "QUEUED" && receipt.operation_class === "READ_ONLY" ? <button type="button" disabled={pending || !executionChannelReady} onClick={() => dispatch.mutate({ requestId: receipt.request_id })} className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"><Play className="h-3.5 w-3.5" />تشغيل القراءة</button> : null}
                  {receipt.status === "AWAITING_APPROVAL" ? <button type="button" disabled={pending || !executionChannelReady} onClick={() => approve.mutate({ requestId: receipt.request_id })} className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"><CheckCircle2 className="h-3.5 w-3.5" />موافقة وإرسال</button> : null}
                  {(["FAILED", "BLOCKED"].includes(receipt.status) && receipt.attempts < receipt.max_attempts) ? <button type="button" disabled={pending || !executionChannelReady} onClick={() => retry.mutate({ requestId: receipt.request_id })} className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-800 hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50"><FileWarning className="h-3.5 w-3.5" />طلب استرداد</button> : null}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}