import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, ClipboardCheck, Layers, LoaderCircle, Mic, Play, Plus, Puzzle, Sparkles, X } from "lucide-react";
import EliasShortcuts from "./EliasShortcuts";
import { accountTarget } from "./eliasAccountsApi";
import { GoogleSessionProvider } from "./EliasGoogle";
import EliasActions, { type Panel, ownerAccessLost } from "./EliasActions";
import { EliasToolsContext } from "./EliasToolsContext";
import { ChatIssue, checkText, postMessage, privateAgentLink, readOwnerStatus, teamSummary } from "./eliasConversation.ts";

const destination = { webhookUrl: "/api/owner/chat" } as const;
const quickActions = [
  { id: "skills", label: "المهارات", Icon: Layers },
  { id: "audit", label: "المهام", Icon: ClipboardCheck },
] as const;

type Turn = { id: string; question: string; answer: string; report?: string; specialist?: string; details?: string };
type Config = { configured: boolean; streaming: boolean; eliasUrl?: string };

function OwnerAnswer({ row }: { row: Turn }) {
  const team = row.specialist === undefined && !row.report ? teamSummary(row.answer) : undefined;
  if (!team) return <p dir="auto" className="whitespace-pre-wrap">{row.answer}</p>;
  return (
    <>
      {team.body && <p dir="auto" className="whitespace-pre-wrap">{team.body}</p>}
      <section aria-label="حصيلة الفريق" className="mt-3 min-w-0 rounded-2xl border border-teal-400/25 bg-teal-950/30 p-3 sm:p-4">
        <h3 className="flex items-center gap-2 font-bold text-teal-100">
          <Layers size={17} aria-hidden />حصيلة الفريق
        </h3>
        <dl className="mt-1 divide-y divide-teal-200/10">
          {team.items.map(({ label, value }) => (
            <div key={label} className="grid gap-0.5 py-2 sm:grid-cols-[5rem_minmax(0,1fr)] sm:gap-2">
              <dt className="font-medium text-teal-200">{label}</dt>
              <dd dir="auto" className="min-w-0 whitespace-pre-wrap text-slate-100 [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-xs leading-5 text-slate-300">ملخص إلياس للمراجعة. إيصال الرد يثبت وصول الرسالة فقط.</p>
      </section>
    </>
  );
}

export default function OwnerN8nChat() {
  const [configuration, setConfiguration] = useState<Config | null>(null);
  const [version, setVersion] = useState(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const tools = useContext(EliasToolsContext);
  const [panel, setPanel] = useState<Panel | null>(() =>
    typeof window !== "undefined" && accountTarget(window.location.search) ? "permissions" : null);
  const [selected, setSelected] = useState("");
  const agent = tools?.agents.find(item => item.id === selected);
  const limit = selected ? 2000 : 8000;
  const remaining = limit - draft.length - (draft ? 1 : 0);
  const input = useRef<HTMLTextAreaElement>(null);
  // Touch browsers do not always focus a button before opening a native dialog.
  const focusAfterPanel = useRef<HTMLElement | null>(null);
  function openPanel(next: Panel, trigger: HTMLButtonElement) {
    focusAfterPanel.current = trigger;
    setPanel(next);
  }
  useLayoutEffect(() => {
    if (panel) return;
    const target = focusAfterPanel.current;
    focusAfterPanel.current = null;
    if (target?.isConnected) target.focus();
  }, [panel]);
  const [busy, setBusy] = useState<"check" | "message" | "action" | "">("");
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

  function chooseAgent(id: string, suggestion?: string) {
    if (id && !tools?.agents.some(item => item.id === id)) return;
    setSelected(id);
    // A skill may suggest a question. Never overwrite a draft or send it.
    if (id && suggestion && suggestion.length <= 2000) {
      setDraft(previous => previous.trim() ? previous : suggestion);
    }
    if (panel) focusAfterPanel.current = input.current;
    else input.current?.focus();
    setPanel(null);
  }

  function insert(text: string) {
    if (!text.trim() || text.length > remaining) return;
    setDraft(value => value ? value + "\n" + text : text);
    focusAfterPanel.current = input.current;
    setPanel(null);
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

  const showTools = !!configuration && !denied;
  // AgentConsole has already verified the active owner. Each account endpoint
  // enforces that independently of whether the conversation backend is up.
  const showComponents = showTools || (!!issue && !denied && !!tools);
  return (
    <section dir="rtl" aria-label="دردشة إلياس الخاصة"
      className="mx-auto min-w-0 max-w-3xl rounded-[1.65rem] border border-[#263749] bg-[#0b1523] text-slate-100 shadow-xl [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-700/60 px-3 py-2 sm:px-5 sm:py-3">
        <div className="flex items-center gap-2">
          <span className="grid size-10 place-items-center rounded-2xl bg-teal-200 text-slate-950"><Sparkles size={21}/></span>
          <div>
            <h2 className="text-lg leading-6 font-bold text-white">إلياس</h2>
            <span role="status" className={connected ? "text-xs text-emerald-300" : "text-xs text-slate-300"}>
              {busy === "check" ? "جارٍ التحقق…" : connected ? "متصل بإلياس" :
                denied ? "يلزم تسجيل الدخول" : !configuration && !issue ? "جارٍ التحميل…" :
                !configuration ? "تعذّر فتح المحادثة" : !ready ? "غير متصل" : issue ? "لم يتأكد الاتصال" : "جاهز للبدء"}
            </span>
          </div>
        </div>
        {showComponents && (
          <button type="button" aria-label="المكوّنات والربط" aria-haspopup="dialog" disabled={!!busy}
            className="flex min-h-11 items-center gap-1.5 rounded-full bg-teal-300/10 px-3 text-sm font-semibold text-teal-100 hover:bg-teal-300/20"
            onClick={event => openPanel("permissions", event.currentTarget)}>
            <Puzzle size={18} aria-hidden/>المكوّنات والربط<ChevronDown size={15} />
          </button>
        )}
      </div>
      <div ref={log} role="log" aria-label="الرسائل" aria-live="polite"
        className={`max-h-[40dvh] space-y-4 overflow-y-auto overscroll-contain px-4 py-3 text-sm leading-7 text-slate-100 empty:hidden sm:py-5 ${turns.length ? "" : "[@media(max-height:660px)]:sr-only"}`}>
        {!turns.length && !denied && !selected && (
          <div className="mx-auto max-w-sm py-1 text-center sm:py-4">
            <p className="text-xl font-bold text-white sm:text-2xl">كيف أساعدك اليوم؟</p>
            <p className="mt-1 text-sm leading-6 text-slate-300">اكتب المهمة مرة واحدة. يجمع إلياس ردود المختصين ويوضّح الدليل والخطوة التالية.</p>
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
            <p dir="auto" className="w-fit max-w-[90%] whitespace-pre-wrap rounded-xl bg-[#15384a] px-4 py-2">{row.question}</p>
            <div className="ms-3 border-s-2 border-teal-700 ps-3">
              <p className="font-semibold text-teal-300">{row.specialist ?? "إلياس"}</p>
              <OwnerAnswer row={row} />
              {row.details && <details className="mt-2 rounded-lg bg-slate-900 p-2">
                <summary className="cursor-pointer text-teal-100">المقتطفات والمراجع</summary>
                <p dir="auto" className="mt-2 whitespace-pre-wrap">{row.details}</p>
              </details>}
              {!row.specialist && <p className="mt-1 text-xs text-slate-400">إيصال الرد <bdi>{row.id}</bdi></p>}
            </div>
          </div>
        ))}
        {busy === "message" && <p>{agent?.name ?? "إلياس"} يراجع طلبك…</p>}
      </div>
      <div className="space-y-3 px-3 pb-3 sm:px-5 sm:pb-5">
        {showTools && (
          <nav aria-label="أدوات إلياس" className="grid grid-cols-3 gap-1.5 pt-1.5">
            {quickActions.map(({ id, label, Icon }) => (
              <button key={id} type="button" disabled={!!busy} aria-haspopup="dialog" onClick={event => openPanel(id, event.currentTarget)}
                className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-2xl bg-slate-800/90 px-1 py-1.5 text-[13px] font-medium text-slate-100 hover:bg-slate-700 focus-visible:outline-teal-200 disabled:opacity-60 sm:min-h-12 sm:flex-row sm:gap-2 sm:text-sm">
                <Icon aria-hidden size={19} className="text-teal-200"/>{label}
              </button>
            ))}
            <button type="button" disabled={!!busy} aria-haspopup="dialog" onClick={event => openPanel("ops", event.currentTarget)}
              className="flex min-h-11 flex-col items-center justify-center gap-1 sm:flex-row sm:gap-2 rounded-2xl border border-teal-300/25 bg-teal-300/10 px-2 py-2 text-sm font-bold text-teal-100 hover:bg-teal-300/20 focus-visible:outline-teal-200 disabled:opacity-60 [@media(max-height:660px)]:px-0.5 [@media(max-height:660px)]:text-[12px] [@media(max-height:660px)]:leading-5">
              <Play aria-hidden size={16} className="fill-teal-200 text-teal-200 [@media(max-height:660px)]:hidden"/>تنفيذ ومتابعة
            </button>
          </nav>
        )}
        {issue && <p role="alert" className="text-sm text-amber-200">{issue.message}</p>}
        {denied ? (
          <a className="text-teal-200 underline" href="/login?next=%2Fadmin%2Fagent-console">الدخول بحساب المالك</a>
        ) : configuration && !selected && !connected && (
          ready ? <div className="space-y-2 text-center">
            <p className="text-[13px] leading-5 text-slate-300 sm:text-sm sm:leading-6">
              بموافقتك نرسل «فحص الشات» ثم رسائلك إلى n8n ومزوّد الذكاء. تجنّب البيانات الخاصة ورموز الدخول.
            </p>
            <button type="button" disabled={!!busy} className="min-h-11 w-full rounded-2xl bg-teal-200 font-bold text-sm text-[#072d2d] hover:bg-teal-100 disabled:opacity-60"
              onClick={() => void send(true)}>
              {busy === "check" ? "جارٍ التحقق…" : "الموافقة وربط إلياس عبر n8n"}
            </button>
          </div> : <p className="text-sm leading-6 text-amber-100">
            {configuration.configured
              ? "يتطلب فحص مَدار ردًا كاملًا من إلياس. وضع البث مفعّل حاليًا."
              : "المحادثة داخل مَدار تحتاج إلى إكمال إعداد الاتصال بإلياس."}
          </p>
        )}
        {showComponents && (
          <>
            {!selected && <EliasShortcuts
              text={draft.trim() || (turns.at(-1)?.report || turns.at(-1)?.specialist ? "" : turns.at(-1)?.question ?? "")}
              hasDraft={!!draft} busy={!!busy} setWorking={active => setBusy(active ? "action" : "")}
              onDenied={deny} onPanel={openPanel} agentUrl={configuration?.eliasUrl}
              onDraft={value => { setDraft(value); input.current?.focus(); }}
            />}
            {selected && (
              <div className="flex items-center gap-2 rounded-2xl bg-slate-800 ps-3 pe-1 text-sm leading-6">
                <p role="status" className="flex-1 py-1.5 text-teal-100">
                  {agent ? agent.name + " · فحص مصادر مَدار فقط" : "المختص غير متاح. اختر وكيلًا آخر."}
                </p>
                <button type="button" aria-label="العودة إلى إلياس" disabled={!!busy} onClick={() => chooseAgent("")}
                  className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-slate-700">
                  <X aria-hidden size={17} />
                </button>
              </div>
            )}
            <form dir="rtl" data-testid="elias-composer" className="rounded-[1.45rem] border border-slate-500/80 bg-[#101e2e] p-2 focus-within:border-teal-200"
              onSubmit={event => { event.preventDefault(); void submit(); }}>
              <textarea ref={input} rows={2} maxLength={limit} dir={draft ? "auto" : "rtl"} aria-label="رسالتك إلى إلياس"
                placeholder={agent ? "اسأل " + agent.name + "…" : "اكتب لإلياس…"} disabled={!!busy}
                className="block max-h-36 min-h-12 w-full resize-none bg-transparent px-3 pt-2 text-base text-white outline-none placeholder:text-slate-400 [field-sizing:content]"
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
                  onClick={event => openPanel("add", event.currentTarget)} className="grid size-11 shrink-0 place-items-center rounded-full border border-slate-600 bg-slate-800 text-white hover:border-teal-300">
                  <Plus size={24} />
                </button>
                <button type="button" aria-label="التحدث" title="التحدث" aria-haspopup="dialog" disabled={!!busy}
                  onClick={event => openPanel("voice", event.currentTarget)} className="grid size-11 shrink-0 place-items-center rounded-full text-white hover:bg-slate-800">
                  <Mic size={22} />
                </button>
                <button type="submit" aria-label="إرسال" title="إرسال" disabled={!canSend}
                  className="grid size-11 shrink-0 place-items-center rounded-full bg-teal-200 text-slate-950 hover:bg-teal-100 disabled:bg-slate-700 disabled:text-slate-300">
                  {busy === "message" ? <LoaderCircle className="animate-spin" size={21}/> : <ArrowUp size={24} strokeWidth={2.5}/>}
                </button>
                <button type="button" aria-label="اختيار الوكيل" aria-haspopup="dialog" disabled={!!busy}
                  className="ms-auto flex min-h-11 min-w-0 items-center gap-1 rounded-full px-2 text-sm text-teal-100 hover:bg-slate-800"
                  onClick={event => openPanel("agents", event.currentTarget)}>
                  <span className="truncate">{selected ? agent?.name ?? "اختر مختصًا" : "إلياس"}</span><ChevronDown className="shrink-0" size={15}/>
                </button>
              </div>
            </form>
            <div className="flex flex-wrap items-center justify-center gap-x-3 text-xs leading-5 text-slate-300">
              <span>خاصة بالمالك · تختفي الرسائل عند مغادرة الصفحة</span>
              {connected && (
                <button type="button" disabled={!!busy} onClick={disconnect}
                  className="min-h-11 px-2 text-teal-100 underline">إنهاء اتصال المحادثة</button>
              )}
            </div>
            <GoogleSessionProvider>
              {panel && <EliasActions initial={panel} onClose={() => setPanel(null)} remaining={remaining} onInsert={insert}
                selected={selected} onSelect={chooseAgent}
                hasDraft={draft.length > 0} onDenied={deny}/>}
            </GoogleSessionProvider>
          </>
        )}
        {!denied && configuration?.eliasUrl && !connected && !busy && (issue || !ready) && (
          <div className="space-y-2 rounded-xl border border-teal-800 bg-teal-950/40 p-3">
            <a href={configuration.eliasUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal-200 px-4 py-2 text-center text-sm font-bold text-slate-950 hover:bg-teal-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-200">
              فتح محادثة إلياس في <bdi>n8n</bdi><span aria-hidden="true">↗</span>
            </a>
            <p className="text-sm leading-6 text-teal-50">
              تُفتح المحادثة في نافذة مستقلة. استخدم حسابك المخوّل في <bdi>n8n</bdi>. لن تُنقل رسائلك أو مسودتك من مَدار. فتح الرابط لا يغيّر الاشتراكات أو الاستدعاءات أو صلاحيات تطبيقات HRB.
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
              className="min-h-11 rounded-lg border border-slate-500 px-4 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-200">
              إعادة محاولة الاتصال
            </button>
            <span className="text-sm text-slate-300">لن تُرسل أي رسالة.</span>
          </div>
        )}
      </div>
    </section>
  );
}
