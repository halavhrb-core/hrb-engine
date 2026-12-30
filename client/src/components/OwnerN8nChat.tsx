import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ChatIssue, checkText, postMessage, privateAgentLink, readOwnerStatus } from "./eliasConversation.ts";

const destination = { webhookUrl: "/api/owner/chat" } as const;
type Turn = { id: string; question: string; answer: string; report?: string };
type Config = { configured: boolean; streaming: boolean; eliasUrl?: string };

export default function OwnerN8nChat() {
  const [configuration, setConfiguration] = useState<Config | null>(null);
  const [version, setVersion] = useState(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<"check" | "message" | "">("");
  const [issue, setIssue] = useState<ChatIssue | null>(null);
  const [connected, setConnected] = useState(false);
  const active = useRef<AbortController | null>(null);
  const session = useRef("");
  const log = useRef<HTMLDivElement>(null);
  const receipts = useRef(new Set<string>());

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let mounted = true;
    setConfiguration(null);
    setIssue(null);
    setConnected(false);
    readOwnerStatus(controller.signal).then(data => {
      if (mounted) setConfiguration({
        configured: data.configured,
        streaming: data.streaming,
        eliasUrl: privateAgentLink(data.eliasUrl),
      });
    }).catch(error => {
      if (!mounted) return;
      const failure = error instanceof ChatIssue ? error : new ChatIssue("تعذّر قراءة حالة المحادثة. أعد فحص الإعدادات.");
      if (failure.denied) {
        setTurns([]);
        setDraft("");
        session.current = "";
        receipts.current.clear();
      }
      setIssue(failure);
    }).finally(() => clearTimeout(timer));
    return () => {
      mounted = false;
      clearTimeout(timer);
      controller.abort();
      active.current?.abort();
      active.current = null;
    };
  }, [version]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [turns, busy]);

  const ready = configuration?.configured && !configuration.streaming;
  const denied = issue?.denied;
  async function send(check: boolean) {
    if (!ready || denied || active.current || (!check && !connected)) return;
    const question = check ? checkText : draft.trim();
    if (!question) return;
    const controller = new AbortController();
    active.current = controller;
    const timeout = setTimeout(() => controller.abort(), 95000);
    setIssue(null);
    setBusy(check ? "check" : "message");
    if (check) setConnected(false);
    try {
      session.current ||= crypto.randomUUID();
      const result = await postMessage(destination, session.current, question, controller.signal);
      if (active.current !== controller || controller.signal.aborted) throw new Error();
      if (receipts.current.has(result.receipt) || (result.report && receipts.current.has(result.report))) {
        throw new ChatIssue("وصل إيصال سابق. تعذّر تأكيد هذا الطلب.");
      }
      receipts.current.add(result.receipt);
      if (result.report) receipts.current.add(result.report);
      if (check && result.report) setConnected(true);
      if (!check) setDraft("");
      setTurns(rows => [...rows, {
        id: result.receipt, question, answer: result.output, report: result.report,
      }]);
    } catch (error) {
      if (active.current !== controller) return;
      const failure = error instanceof ChatIssue ? error : new ChatIssue(
        "لم يُؤكَّد الرد. قد يكون الطلب وصل بالفعل. تحقّق قبل إرساله مرة أخرى."
      );
      if (failure.denied) {
        setTurns([]);
        setDraft("");
        setConfiguration(null);
        session.current = "";
        receipts.current.clear();
      }
      if (!failure.notSent) setConnected(false);
      setIssue(failure);
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) {
        active.current = null;
        setBusy("");
      }
    }
  }

  return (
    <section dir="rtl" aria-label="دردشة إلياس الخاصة"
      className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-cyan-900/70 bg-slate-950 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
        <h2 className="font-semibold text-white">إلياس · محادثة المالك</h2>
        <span role="status" className={connected ? "text-sm text-emerald-300" : "text-sm text-slate-300"}>
          {busy === "check" ? "جارٍ التحقق…" : connected ? "متصل بإلياس" :
            denied ? "يلزم تسجيل الدخول" : !configuration && !issue ? "جارٍ قراءة الإعدادات…" :
            !configuration ? "تعذّر الفحص" : !ready ? "غير متصل داخل مَدار" : issue ? "لم يتأكد الاتصال" : "بانتظار التحقق"}
        </span>
      </div>
      <div ref={log} role="log" aria-label="الرسائل" aria-live="polite"
        className="max-h-[52dvh] space-y-4 overflow-y-auto overscroll-contain p-4 text-sm leading-7 text-slate-100">
        {!turns.length && !denied && (
          <p className="text-slate-200">
            {connected ? "اكتب طلبك لإلياس." : "هذه المحادثة خاصة بالمالك."} يمكنك متابعة الاشتراكات والاستدعاءات وصلاحيات تطبيقات HRB.
          </p>
        )}
        {turns.map(row => row.report ? (
          <details key={row.id} className="rounded-xl border border-emerald-900 bg-emerald-950/30 p-3">
            <summary className="cursor-pointer text-emerald-200">
              وصل رد إلياس · الفحص رقم <bdi>{row.report}</bdi>
            </summary>
            <p className="mt-2 whitespace-pre-wrap break-words">{row.answer}</p>
            <p className="text-xs text-slate-400">إيصال المحادثة <bdi>{row.id}</bdi></p>
          </details>
        ) : (
          <div key={row.id} className="space-y-3 [overflow-wrap:anywhere]">
            <p dir="auto" className="w-fit max-w-[90%] whitespace-pre-wrap rounded-xl bg-cyan-950 px-4 py-2">{row.question}</p>
            <div className="ms-3 border-s-2 border-cyan-700 ps-3">
              <p className="font-semibold text-cyan-300">إلياس</p>
              <p dir="auto" className="whitespace-pre-wrap">{row.answer}</p>
              <p className="mt-1 text-xs text-slate-400">إيصال الرد <bdi>{row.id}</bdi></p>
            </div>
          </div>
        ))}
        {busy === "message" && <p>إلياس يراجع طلبك…</p>}
      </div>
      <div className="space-y-3 border-t border-slate-800 p-4">
        {issue && <p role="alert" className="text-sm text-amber-200">{issue.message}</p>}
        {denied ? (
          <a className="text-cyan-200 underline" href="/login?next=%2Fadmin%2Fagent-console">الدخول بحساب المالك</a>
        ) : ready ? (
          <>
            {!connected && (
              <p className="text-sm leading-6 text-slate-300">
                زر التحقق يرسل «فحص الشات» فقط. بموافقتك تُعالَج هذه العبارة ورسائلك اللاحقة عبر n8n ومزوّد الذكاء الاصطناعي.
                لا ترسل بيانات شخصية أو رموز دخول.
              </p>
            )}
            {connected && (
              <form className="flex items-end gap-2" onSubmit={event => {
                event.preventDefault();
                void send(false);
              }}>
                <textarea rows={2} maxLength={8000} dir="auto" aria-label="رسالتك إلى إلياس"
                  placeholder="اكتب لإلياس…" disabled={!!busy}
                  className="min-w-0 flex-1 resize-y rounded-xl border border-slate-600 bg-slate-900 p-3 text-base text-white placeholder:text-slate-400"
                  value={draft} onChange={event => setDraft(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      void send(false);
                    }
                  }} />
                <Button disabled={!!busy || !draft.trim()} type="submit">إرسال</Button>
              </form>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" variant={connected ? "ghost" : "default"} disabled={!!busy}
                onClick={() => void send(true)}>
                {busy === "check" ? "جارٍ التحقق…" : connected ? "تحقق من الاتصال" : "الموافقة والتحقق من الاتصال"}
              </Button>
              <p className="text-xs text-slate-400">تظهر رسائل هذه الجلسة حتى مغادرة الصفحة.</p>
            </div>
          </>
        ) : configuration ? (
          <p className="text-sm leading-6 text-amber-100">
            {configuration.configured
              ? "يتطلب فحص مَدار ردًا كاملًا من إلياس. وضع البث مفعّل حاليًا."
              : "المحادثة داخل مَدار تحتاج إلى إكمال إعداد الاتصال بإلياس."}
          </p>
        ) : null}
        {!denied && configuration?.eliasUrl && !connected && !busy && (issue || !ready) && (
          <div className="space-y-2 rounded-xl border border-cyan-800 bg-cyan-950/40 p-3">
            <a href={configuration.eliasUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-cyan-300 px-4 py-2 text-center text-sm font-bold text-slate-950 hover:bg-cyan-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200">
              فتح محادثة إلياس في <bdi>n8n</bdi><span aria-hidden="true">↗</span>
            </a>
            <p className="text-sm leading-6 text-cyan-50">
              تُفتح المحادثة في نافذة مستقلة. استخدم حسابك المخوّل في <bdi>n8n</bdi>. لن تُنقل رسائلك أو مسودتك من مَدار.
            </p>
          </div>
        )}
        {!denied && configuration && !configuration.eliasUrl && !ready && (
          <p className="text-sm leading-6 text-slate-200">
            رابط إلياس المباشر غير متاح. يلزم ضبط رابط المحادثة الخاصة في إعدادات خادم مَدار، ثم إعادة الفحص.
          </p>
        )}
        {!denied && !connected && !busy && (issue || (configuration && !ready)) && (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => setVersion(value => value + 1)}
              className="min-h-11 rounded-lg border border-slate-500 px-4 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200">
              إعادة فحص إعدادات مَدار
            </button>
            <span className="text-sm text-slate-300">يقرأ الإعدادات فقط دون إرسال أي رسالة.</span>
          </div>
        )}
      </div>
    </section>
  );
}
