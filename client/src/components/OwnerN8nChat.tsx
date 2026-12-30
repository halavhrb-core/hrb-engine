import { useContext, useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, LoaderCircle, Mic, Plus, ShieldCheck, Sparkles } from "lucide-react";
import EliasActions, { type Panel, ownerAccessLost } from "./EliasActions";
import { EliasToolsContext } from "./EliasToolsContext";
import { ChatIssue, checkText, postMessage, privateAgentLink, readOwnerStatus } from "./eliasConversation.ts";

const destination = { webhookUrl: "/api/owner/chat" } as const;
type Turn = { id: string; question: string; answer: string; report?: string; specialist?: string; details?: string };
type Config = { configured: boolean; streaming: boolean; eliasUrl?: string };

export default function OwnerN8nChat() {
  const [configuration, setConfiguration] = useState<Config | null>(null);
  const [version, setVersion] = useState(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const tools = useContext(EliasToolsContext);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [selected, setSelected] = useState("");
  const agent = tools?.agents.find(item => item.id === selected);
  const limit = selected ? 2000 : 8000;
  const remaining = limit - draft.length - (draft ? 1 : 0);
  const input = useRef<HTMLTextAreaElement>(null);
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
  function disconnect() {
    setConnected(false);
    session.current = "";
    receipts.current.clear();
    setPanel(null);
  }

  function deny() {
    disconnect();
    setTurns([]);
    setDraft("");
    setConfiguration(null);
    setIssue(new ChatIssue("يلزم الدخول بحساب المالك.", true));
  }

  function insert(text: string) {
    if (!text.trim() || text.length > remaining) return;
    setDraft(value => value ? value + "\n" + text : text);
    setPanel(null);
    input.current?.focus();
  }

  const canSend = !busy && !denied && !!configuration && !!draft.trim() && draft.length <= limit
    && (selected ? !!agent : ready && connected);

  async function submit() {
    if (!canSend || active.current) return;
    if (!selected) return send(false);
    if (!agent || !tools) return;
    const question = draft.trim();
    const controller = new AbortController();
    active.current = controller;
    setBusy("message");
    setIssue(null);
    try {
      const { summary: answer, details } = await tools.ask(selected, question);
      if (controller.signal.aborted) return;
      const id = crypto.randomUUID();
      setTurns(rows => [...rows, { id, question, answer, details, specialist: agent.name }]);
      setDraft("");
    } catch (error) {
      if (controller.signal.aborted) return;
      if (ownerAccessLost(error)) deny();
      else setIssue(new ChatIssue("تعذّر تأكيد رد المختص. بقيت المسودة لديك."));
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy("");
      }
    }
  }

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
      className="mx-auto max-w-3xl overflow-hidden rounded-3xl border border-slate-700/80 bg-slate-950 text-slate-100 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-800 px-3 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <span className="grid size-10 place-items-center rounded-2xl border border-cyan-300/20 bg-cyan-300/10 text-cyan-200"><Sparkles size={21}/></span>
          <div>
            <h2 className="text-base font-bold text-white">إلياس</h2>
            <span role="status" className={connected ? "text-xs text-emerald-300" : "text-xs text-slate-300"}>
              {busy === "check" ? "جارٍ التحقق…" : connected ? "متصل بإلياس" :
                denied ? "يلزم تسجيل الدخول" : !configuration && !issue ? "جارٍ التحميل…" :
                !configuration ? "تعذّر الفحص" : !ready ? "غير متصل" : issue ? "لم يتأكد الاتصال" : "بانتظار التحقق"}
            </span>
          </div>
        </div>
        {configuration && !denied && (
          <button type="button" aria-label="الصلاحيات" aria-haspopup="dialog" disabled={!!busy}
            className="flex min-h-11 items-center gap-1.5 rounded-full border border-slate-700 px-3 text-sm text-slate-100 hover:bg-slate-800"
            onClick={() => setPanel("permissions")}>
            <ShieldCheck size={18} className="text-cyan-200"/>الصلاحيات<ChevronDown size={15} />
          </button>
        )}
      </div>
      <div ref={log} role="log" aria-label="الرسائل" aria-live="polite"
        className="max-h-[48dvh] space-y-4 overflow-y-auto overscroll-contain p-4 text-sm leading-7 text-slate-100">
        {!turns.length && !denied && (
          <div className="mx-auto max-w-sm py-5 text-center sm:py-9">
            <p className="mb-2 text-xl font-bold text-white">بماذا أساعدك اليوم؟</p>
            <p className="text-sm leading-6 text-slate-300">يمكنك متابعة الاشتراكات والاستدعاءات وصلاحيات تطبيقات HRB.</p>
          </div>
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
              <p className="font-semibold text-cyan-300">{row.specialist ?? "إلياس"}</p>
              <p dir="auto" className="whitespace-pre-wrap">{row.answer}</p>
              {row.details && <details className="mt-2 rounded-lg bg-slate-900 p-2">
                <summary className="cursor-pointer text-cyan-100">المقتطفات والمراجع</summary>
                <p dir="auto" className="mt-2 whitespace-pre-wrap">{row.details}</p>
              </details>}
              {!row.specialist && <p className="mt-1 text-xs text-slate-400">إيصال الرد <bdi>{row.id}</bdi></p>}
            </div>
          </div>
        ))}
        {busy === "message" && <p>{agent?.name ?? "إلياس"} يراجع طلبك…</p>}
      </div>
      <div className="space-y-3 px-3 pb-4 sm:px-5">
        {issue && <p role="alert" className="text-sm text-amber-200">{issue.message}</p>}
        {denied ? (
          <a className="text-cyan-200 underline" href="/login?next=%2Fadmin%2Fagent-console">الدخول بحساب المالك</a>
        ) : configuration && !selected && !connected && (
          ready ? <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
            <p className="text-sm leading-6 text-slate-300">
              بموافقتك يُرسل «فحص الشات» ثم تُعالج رسائلك عبر n8n ومزوّد الذكاء الاصطناعي. لا ترسل بيانات شخصية أو رموز دخول.
            </p>
            <button type="button" disabled={!!busy} className="mt-2 min-h-11 w-full rounded-xl bg-cyan-300 font-bold text-sm text-slate-950 hover:bg-cyan-200 disabled:opacity-60"
              onClick={() => void send(true)}>
              {busy === "check" ? "جارٍ التحقق…" : "الموافقة والتحقق من الاتصال"}
            </button>
          </div> : <p className="text-sm leading-6 text-amber-100">
            {configuration.configured
              ? "يتطلب فحص مَدار ردًا كاملًا من إلياس. وضع البث مفعّل حاليًا."
              : "المحادثة داخل مَدار تحتاج إلى إكمال إعداد الاتصال بإلياس."}
          </p>
        )}
        {!denied && configuration && (
          <>
            {selected && <p role="status" className="text-sm leading-6 text-cyan-100">
              {agent ? "سيصل نص المسودة فقط إلى " + agent.name + " لفحص المصادر داخل مَدار." : "المختص غير متاح. اختر وكيلًا آخر."}
            </p>}
            <form dir="rtl" data-testid="elias-composer" className="rounded-[1.6rem] border border-slate-600 bg-slate-900 p-2 focus-within:border-cyan-300/70"
              onSubmit={event => { event.preventDefault(); void submit(); }}>
              <textarea ref={input} rows={2} maxLength={limit} dir={draft ? "auto" : "rtl"} aria-label="رسالتك إلى إلياس"
                placeholder={agent ? "اسأل " + agent.name + "…" : "اكتب لإلياس…"} disabled={!!busy}
                className="block max-h-44 min-h-16 w-full resize-none bg-transparent px-3 pt-2 text-base text-white outline-none placeholder:text-slate-400 [field-sizing:content]"
                value={draft} onChange={event => setDraft(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing &&
                      window.matchMedia("(pointer: fine)").matches) {
                    event.preventDefault();
                    void submit();
                  }
                }} />
              {draft.length >= limit * 0.9 && <span className="px-3 text-xs text-amber-200" role="status">
                {draft.length > limit && "اختصر المسودة · "}<bdi>{draft.length} / {limit}</bdi>
              </span>}
              <div dir="rtl" className="flex items-center gap-1">
                <button type="button" aria-label="إضافة" title="إضافة" aria-haspopup="dialog" disabled={!!busy}
                  onClick={() => setPanel("add")} className="grid size-11 shrink-0 place-items-center rounded-full border border-slate-600 bg-slate-800 text-white hover:border-cyan-300">
                  <Plus size={24} />
                </button>
                <button type="button" aria-label="التحدث" title="التحدث" aria-haspopup="dialog" disabled={!!busy}
                  onClick={() => setPanel("voice")} className="grid size-11 shrink-0 place-items-center rounded-full text-white hover:bg-slate-800">
                  <Mic size={22} />
                </button>
                <button type="submit" aria-label="إرسال" title="إرسال" disabled={!canSend}
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-cyan-300 text-slate-950 hover:bg-cyan-200 disabled:bg-slate-700 disabled:text-slate-300">
                  {busy === "message" ? <LoaderCircle className="animate-spin" size={21}/> : <ArrowUp size={24} strokeWidth={2.5}/>}
                </button>
                <button type="button" aria-label="اختيار الوكيل" aria-haspopup="dialog" disabled={!!busy}
                  className="ms-auto flex min-h-11 min-w-0 items-center gap-1 rounded-full px-2 text-sm text-cyan-100 hover:bg-slate-800"
                  onClick={() => setPanel("agents")}>
                  <span className="truncate">{selected ? agent?.name ?? "اختر مختصًا" : "إلياس"}</span><ChevronDown className="shrink-0" size={15}/>
                </button>
              </div>
            </form>
            <p className="text-center text-xs leading-5 text-slate-400">محادثة خاصة بالمالك · تظهر الرسائل حتى مغادرة الصفحة</p>
            {panel && <EliasActions initial={panel} onClose={() => setPanel(null)} remaining={remaining} onInsert={insert}
              selected={selected} onSelect={id => { setSelected(id); setPanel(null); }}
              connected={connected} ready={!!ready} disconnect={disconnect} onDenied={deny}/>}
          </>
        )}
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
