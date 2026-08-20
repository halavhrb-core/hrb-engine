import { useState } from "react";
import { AlertTriangle, BrainCircuit, CheckCircle2, FileSearch, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { trpc } from "@/lib/trpc";

const statusTone: Record<string, string> = {
  AWAITING_OWNER: "bg-violet-100 text-violet-800 border-violet-200",
  APPROVED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  REJECTED: "bg-slate-100 text-slate-800 border-slate-200",
  BLOCKED: "bg-rose-100 text-rose-800 border-rose-200",
  GATING: "bg-sky-100 text-sky-800 border-sky-200",
};

function Badge({ value }: { value: string }) {
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${statusTone[value] ?? "bg-slate-100 text-slate-700 border-slate-200"}`}>{value}</span>;
}

export default function DecisionPulseWorkspace() {
  const [question, setQuestion] = useState("");
  const [agentId, setAgentId] = useState("platform-maintenance");
  const [reason, setReason] = useState("أوافق على فحص قراءة فقط مقيد بالمصدر دون أي تنفيذ أو اتصال خارجي.");
  const agents = trpc.sourceAgent.listAgents.useQuery(undefined, { retry: false });
  const recent = trpc.decisionPulse.recent.useQuery(undefined, { retry: false });
  const create = trpc.decisionPulse.create.useMutation({ onSuccess: () => { setQuestion(""); void recent.refetch(); } });
  const decide = trpc.decisionPulse.decide.useMutation({ onSuccess: () => void recent.refetch() });
  const active = create.data;

  return (
    <section className="rounded-2xl border border-violet-200 bg-white shadow-sm" dir="rtl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-100 bg-violet-50/60 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-gradient-to-br from-violet-700 to-fuchsia-600 p-2.5 text-white"><BrainCircuit className="h-5 w-5" /></div>
          <div>
            <h2 className="font-bold text-slate-900">نبض القرار التشغيلي</h2>
            <p className="text-xs text-slate-600">ست بوابات مستقلة → اقتراحان مقيدان بالدليل → قرار مالك فقط. لا تنفيذ تلقائي.</p>
          </div>
        </div>
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-violet-800"><ShieldCheck className="h-4 w-4" />Zero Trust · Source Bound · Owner Approved</div>
      </header>

      <div className="space-y-5 p-5">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
          لا تضع بيانات شخصية أو مفاتيح أو كلمات مرور في السؤال. الطلبات عالية الخطورة أو غير المثبتة تُحجب ولا تنتج اقتراحًا قابلاً للتنفيذ.
        </div>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px]">
          <textarea value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={2000} placeholder="اكتب سؤالًا تشغيليًا محددًا ومقيدًا بالمصدر؛ مثال: ما الدليل المثبت على عائق النشر الحالي؟" className="min-h-28 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none ring-violet-500 focus:ring-2" />
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-700">الوكيل المتخصص
              <select value={agentId} onChange={(event) => setAgentId(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                {(agents.data?.agents ?? []).map((agent) => <option key={agent.id} value={agent.id}>{agent.name_ar}</option>)}
              </select>
            </label>
            <button type="button" disabled={question.trim().length < 12 || create.isPending} onClick={() => create.mutate({ question, agentId })} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-800 disabled:opacity-50">
              {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSearch className="h-4 w-4" />} تشغيل البوابات الست
            </button>
          </div>
        </div>
        {create.error ? <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{create.error.message}</div> : null}

        {active ? (
          <article className="space-y-4 rounded-2xl border border-violet-200 bg-violet-50/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold text-slate-900">نتيجة نبض القرار</h3><p className="mt-1 font-mono text-xs text-slate-500">{active.decisionId}</p></div><Badge value={active.status} /></div>
            {active.status === "BLOCKED" ? <div className="flex gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{active.refusal}</div> : null}
            {active.status === "AWAITING_OWNER" ? <>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {["D1 النطاق والصلاحية", "D2 الدليل والحداثة", "D3 التخصص", "D4 سياسة المخاطر", "D5 اقتراح مستقل أ", "D6 اقتراح مستقل ب"].map((gate) => <div key={gate} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900"><CheckCircle2 className="ml-1 inline h-3.5 w-3.5" />{gate}</div>)}
              </div>
              <p className="text-xs text-slate-600">الدليل المتحقق: {active.evidence.length} مصدر/مصادر. الاقتراحان لا يعرف أحدهما صياغة الآخر، ولا يرسلان أي عمل إلى مزود أو خادم.</p>
              <div className="grid gap-3 lg:grid-cols-2">
                {active.proposals.map((proposal) => (
                  <div key={proposal.slot} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2"><strong className="text-sm text-slate-900">الاقتراح {proposal.slot}</strong><span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">ثقة الأدلة {proposal.evidenceConfidence}%</span></div>
                    <p className="mt-3 text-sm font-semibold text-violet-900">{proposal.actionSummary}</p>
                    <p className="mt-2 text-xs leading-5 text-slate-600">{proposal.rationaleSummary}</p>
                    <p className="mt-3 text-xs text-rose-700">محظور: {proposal.prohibitions.join(" · ")}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <label className="block text-xs font-semibold text-slate-700">سبب قرار المالك
                  <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={1000} className="mt-1.5 min-h-20 w-full rounded-lg border border-slate-300 p-2 text-sm" />
                </label>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={reason.trim().length < 8 || decide.isPending} onClick={() => decide.mutate({ decisionId: active.decisionId, action: "APPROVE_READ_ONLY", reason })} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"><CheckCircle2 className="h-3.5 w-3.5" />اعتماد قراءة فقط</button>
                  <button type="button" disabled={reason.trim().length < 8 || decide.isPending} onClick={() => decide.mutate({ decisionId: active.decisionId, action: "REJECT", reason })} className="inline-flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"><XCircle className="h-3.5 w-3.5" />رفض الاقتراحين</button>
                </div>
                {decide.error ? <p className="mt-2 text-xs text-rose-700">{decide.error.message}</p> : null}
              </div>
            </> : null}
          </article>
        ) : null}

        <div>
          <h3 className="mb-2 text-sm font-bold text-slate-900">قرارات نبض أخيرة</h3>
          {(recent.data?.decisions ?? []).length === 0 ? <div className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">لا توجد قرارات مسجلة في هذه الجلسة بعد.</div> : <div className="space-y-2">{(recent.data?.decisions ?? []).map((item: any) => <div key={item.decision_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-3"><div><p className="text-sm font-semibold text-slate-900">{item.domain}</p><p className="mt-1 text-xs text-slate-500">{item.request_summary}</p></div><Badge value={item.status} /></div>)}</div>}
        </div>
      </div>
    </section>
  );
}
