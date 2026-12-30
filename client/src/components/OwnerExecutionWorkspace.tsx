import { useState } from "react";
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

// Capabilities are derived from server configuration, not a live connection test.
const labels: Record<string, string> = {
  EXECUTION_READY: "مفعّل في الإعدادات",
  CONNECTED: "يوجد مفتاح على الخادم",
  READ_ONLY: "قراءة فقط",
  AUTH_REQUIRED: "بانتظار التفعيل",
  UNAVAILABLE: "غير مهيأ",
  SUCCEEDED: "أبلغت القناة بالنجاح",
  FAILED: "فشلت المحاولة",
  BLOCKED: "الطلب متوقف",
  QUEUED: "بانتظار الإرسال",
  AWAITING_APPROVAL: "بانتظار موافقة المالك",
  RUNNING: "قيد المعالجة",
  RETRYING: "قيد إعادة المحاولة",
  CANCELLED: "ملغى",
  EXECUTION: "تنفيذ",
  NOT_DISPATCHED: "لم يُرسل",
  AUTHORIZATION_REQUIRED: "يتطلب تفويض القناة",
  OWNER_SECOND_APPROVAL_REQUIRED: "يتطلب موافقة مستقلة",
  OWNER_SECOND_APPROVAL_GRANTED: "سُجلت الموافقة المستقلة",
  DISPATCHED: "أُرسل إلى القناة",
  RECOVERY_ELIGIBLE: "يمكن مراجعة إعادة المحاولة",
  RETRY_REQUESTED: "طُلبت إعادة المحاولة",
  INDEPENDENT_EXECUTION_APPROVAL_REQUIRED: "يتطلب هذا القرار موافقة مستقلة على التنفيذ",
  N8N_EXECUTION_NOT_READY: "قناة التنفيذ غير مهيأة",
  N8N_TIMEOUT: "انتهت مهلة الانتظار. تحقّق من النتيجة قبل إعادة الإرسال.",
  N8N_DISPATCH_FAILED: "تعذّر تأكيد الإرسال. راجع النتيجة قبل إعادة المحاولة.",
};

function providerDetail(provider: string, status: string) {
  if (provider === "n8n") {
    if (status === "AUTH_REQUIRED") return "لم يُضبط عنوان استقبال طلبات التنفيذ على خادم مَدار.";
    if (status === "READ_ONLY") return "العنوان موجود. يلزم التحقق من رمز الربط وتفعيل الإرسال على الخادم.";
    if (status === "EXECUTION_READY") return "ضُبط عنوان القناة ورمزها وفُعّل الإرسال. تخضع الطلبات لفحص الخصوصية.";
  }
  if (status === "UNAVAILABLE") return "لم يظهر مفتاح في إعدادات تشغيل الخادم. قد توجد إعدادات أخرى تخص المنشأة.";
  if (status === "CONNECTED") return "لم يُختبر المفتاح أو نطاق صلاحياته في هذه الصفحة.";
  if (status === "EXECUTION_READY") return "فُعّل الخيار في مَدار. يلزم التحقق من الاتصال والصلاحيات لدى الخدمة.";
  if (status !== "AUTH_REQUIRED") return "تعذّر تحديد الإعداد المطلوب لهذه الخدمة.";
  if (provider === "HRB705") return "التنفيذ عن بُعد معطّل. يلزم اعتماد قناة الخادم وتفعيلها. لا يدل ذلك على توقف الموقع.";
  if (provider === "GitHub") return "يلزم اعتماد وصول الخادم إلى المستودع وتفعيل التنفيذ في مَدار.";
  if (provider === "Microsoft") return "يلزم اعتماد صلاحيات التطبيق في مايكروسوفت وتفعيل التنفيذ في مَدار.";
  if (provider === "Gemini/Google") return "يلزم اعتماد صلاحيات خدمة جوجل وتفعيل التنفيذ في مَدار.";
  return "يلزم مراجعة إعدادات التفويض على الخادم.";
}

function requestError(message: string) {
  if (message.includes("مؤسسة") || message.includes("معرف المؤسسة")) return "اختر منشأة مفعّلة مرتبطة بحسابك للوصول إلى طلباتها.";
  if (message.includes("البيانات الشخصية")) return "أزل البيانات الشخصية والحساسة من نص المهمة قبل حفظها.";
  if (message.includes("معالجة النصوص الخارجية")) return "معالجة النصوص خارج مَدار مغلقة. راجع حالة الطلب قبل إعادة المحاولة.";
  return "تعذّر تأكيد الطلب. حدّث السجل قبل إعادة المحاولة لتجنب التكرار.";
}

function Status({ value }: { value: string }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${tone[value] ?? tone.UNAVAILABLE}`}>{labels[value] ?? "الحالة غير مؤكدة"}</span>;
}

export default function OwnerExecutionWorkspace({ agentId }: { agentId?: string }) {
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
  const executionChannelReady = !capabilities.isError && !capabilities.isFetching && !recent.isError
    && n8nCapability?.status === "EXECUTION_READY";
  const normalizedAgentId = agentId && agentId !== "auto" ? agentId : undefined;

  // A question asked elsewhere must never prefill an operational request.
  const prefix = normalizedAgentId ? `[HRB_AGENT:${normalizedAgentId}]\n` : "";
  const taskLimit = 2000 - prefix.length;
  const validTask = task.trim().length >= 3 && task.length <= taskLimit;
  const submitBoundRequest = () => {
    if (!validTask || pending) return;
    submit.mutate({ task: prefix + task.trim(), operationClass });
  };

  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm [overflow-wrap:anywhere]" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-3 py-4 sm:px-5">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-600 p-2.5 text-white"><Bot className="h-5 w-5" /></div>
          <div>
            <h2 className="font-bold text-slate-900">مساحة تنفيذ المالك</h2>
            <p className="mt-1 text-sm text-slate-700">راجع إعدادات الأدوات وسجّل طلبات العمل هنا. للمحادثة استخدم إلياس أعلى الصفحة.</p>
            <p className="mt-1 text-xs font-semibold text-indigo-700">{normalizedAgentId ? `الوكيل المرتبط: ${normalizedAgentId}` : "التوجيه: تلقائي من HRB"}</p>
          </div>
        </div>
        <button type="button" onClick={() => { void capabilities.refetch(); void recent.refetch(); }} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <RefreshCw className={`h-4 w-4 ${capabilities.isFetching || recent.isFetching ? "animate-spin" : ""}`} /> تحديث الإعدادات والسجل
        </button>
      </header>

      <div className="space-y-4 p-3 sm:p-5">
        <a href="#elias-owner-chat" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-sm font-bold text-indigo-900 underline">
          <Bot className="h-4 w-4" /> اسأل إلياس في المحادثة
        </a>
        <p className="text-sm leading-6 text-slate-700">هذه قراءة لإعدادات الخادم فقط. لكل أداة تفويض مستقل عن تسجيل الدخول والمحادثة. لا تحتاج إلى إدخال كلمات مرور أو مفاتيح هنا.</p>
        {capabilities.isLoading && <p role="status">جارٍ قراءة إعدادات الأدوات…</p>}
        {capabilities.isError ? <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">تعذّر قراءة إعدادات الأدوات. حدّث الحالة من حساب المالك.</div> : null}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {(capabilities.isError ? [] : capabilities.data?.capabilities ?? []).map((item) => (
            <div key={item.provider} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm text-slate-900">{item.provider}</strong>{item.provider === "n8n" && item.status === "READ_ONLY"
                ? <span className="text-sm font-semibold text-amber-900">الإرسال معطّل</span>
                : <Status value={item.status} />}</div>
              <p className="mt-2 text-sm leading-6 text-slate-700">{providerDetail(item.provider, item.status)}</p>
            </div>
          ))}
        </div>

        {!capabilities.isFetching && !executionChannelReady ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            الإرسال الخارجي متوقف هنا. حفظ الطلب في سجل المنشأة لا يشغّل أي أداة. بعد تفعيل القناة، يلزم إرسال الفحص أو اعتماد التنفيذ من سجل الطلبات.
          </div>
        ) : null}

        <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-indigo-950"><ShieldCheck className="h-4 w-4" />تسجيل مهمة للمنشأة</div>
          <label htmlFor="owner-execution-task" className="mb-2 block text-sm text-slate-800">اكتب إجراءً محدداً من دون بيانات شخصية. تُحفظ المهمة أولاً، ثم تقرر إرسالها من السجل.</label>
          <textarea id="owner-execution-task" disabled={pending} value={task} onChange={(event) => setTask(event.target.value)} maxLength={taskLimit} placeholder="مثال — افحص حالة آخر نشر لمَدار وأعد رقم الإصدار." className="min-h-24 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none ring-indigo-500 focus:ring-2" />
          {task.length > 0 && !validTask && <p role="alert" className="text-sm text-rose-800">اكتب من ٣ إلى {taskLimit} حرفاً.</p>}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700">نوع الطلب
              <select disabled={pending} value={operationClass} onChange={(event) => setOperationClass(event.target.value as "READ_ONLY" | "EXECUTION")} className="min-h-11 min-w-0 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900">
                <option value="READ_ONLY">فحص قراءة فقط</option>
                <option value="EXECUTION">تنفيذ يتطلب موافقة</option>
              </select>
            </label>
            <button type="button" disabled={!validTask || pending} onClick={submitBoundRequest} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
              {submit.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} حفظ في السجل فقط
            </button>
          </div>
          {submit.isSuccess && !task && <p role="status" className="mt-3 text-sm text-indigo-900">حُفظ الطلب في السجل دون إرسال. راجع حالته قبل المتابعة.</p>}
          {submit.error ? <p className="mt-3 text-sm text-rose-700">{requestError(submit.error.message)}</p> : null}
        </div>

        <div>
          <div className="mb-3 flex items-center gap-2"><Clock3 className="h-4 w-4 text-slate-500" /><h3 className="text-sm font-bold text-slate-900">سجل الطلبات والإيصالات</h3></div>
          {(dispatch.error || approve.error || retry.error) && <p role="alert" className="mb-3 text-sm text-rose-800">{requestError((dispatch.error || approve.error || retry.error)?.message ?? "")}</p>}
          {recent.isLoading ? <div className="py-4 text-sm text-slate-500">جارٍ تحميل الإيصالات…</div> : null}
          {recent.isError ? <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{requestError(recent.error.message)}</div> : null}
          {!recent.isLoading && !recent.isError && (recent.data?.receipts.length ?? 0) === 0 ? <div className="rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-500">لا توجد طلبات تنفيذ مسجلة لهذا المالك بعد.</div> : null}
          <div className="space-y-2">
            {(recent.isError ? [] : recent.data?.receipts ?? []).map((receipt) => (
              <article key={receipt.request_id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex min-w-0 flex-wrap items-center gap-2"><Status value={receipt.status} /><bdi className="font-mono text-xs text-slate-600">{receipt.request_id}</bdi></div><span className="text-xs text-slate-500">{labels[receipt.operation_class] ?? "طلب"} · {receipt.executor === "n8n" ? "n8n" : labels[receipt.executor] ?? "غير محدد"}</span></div>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600"><span>محاولات: {receipt.attempts}/{receipt.max_attempts}</span>{labels[receipt.recovery_status] && <span>{labels[receipt.recovery_status]}</span>}{receipt.error_code ? <span className="text-rose-700">{labels[receipt.error_code] ?? "تعذّر التحقق من نتيجة التنفيذ"}</span> : null}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {receipt.status === "QUEUED" && receipt.operation_class === "READ_ONLY" ? <button type="button" disabled={pending || !executionChannelReady} onClick={() => dispatch.mutate({ requestId: receipt.request_id })} className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"><Play className="h-3.5 w-3.5" />تشغيل القراءة</button> : null}
                  {receipt.status === "AWAITING_APPROVAL" ? <button type="button" disabled={pending || !executionChannelReady} onClick={() => approve.mutate({ requestId: receipt.request_id })} className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"><CheckCircle2 className="h-3.5 w-3.5" />موافقة وإرسال</button> : null}
                  {(["FAILED", "BLOCKED"].includes(receipt.status) && receipt.attempts < receipt.max_attempts) ? <button type="button" disabled={pending || !executionChannelReady} onClick={() => retry.mutate({ requestId: receipt.request_id })} className="inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-800 hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50"><FileWarning className="h-3.5 w-3.5" />إعادة الإرسال</button> : null}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
