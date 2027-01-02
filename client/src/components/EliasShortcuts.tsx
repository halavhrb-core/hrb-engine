import { useContext, useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { errors, RequestFailure } from "./eliasAccountsApi";
import { channelTarget, connectService, ownerIntent, verifyChannel, type Channel } from "./eliasIntents";
import { EliasToolsContext } from "./EliasToolsContext";
import { geminiFailures } from "./EliasGoogle";
import type { Panel } from "./EliasActions";

type Props = {
  text: string;
  hasDraft: boolean;
  busy: boolean;
  setWorking: (working: boolean) => void;
  onDenied: () => void;
  onPanel: (panel: Panel, opener: HTMLButtonElement) => void;
  onDraft: (text: string) => void;
  agentUrl?: string;
};

const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-800 px-3 py-2 font-semibold text-teal-100 hover:bg-slate-700 disabled:opacity-60";
const login = { Gmail: "https://mail.google.com/", Drive: "https://drive.google.com/",
  Outlook: "https://outlook.office.com/", OneDrive: "https://onedrive.live.com/" };
const serviceLink = { className: button, target: "_blank", rel: "noopener noreferrer", referrerPolicy: "no-referrer" } as const;
const buildPrefix = "جهّز طلب بناء لمَدار وحدّد المختص والخطوات ومعايير الاختبار. اعرضه للمراجعة قبل أي تنفيذ أو نشر.";

type Feedback = { message: string; ok?: boolean; review?: Channel | "accounts" };

function reason(channel: Channel, code: string) {
  if (code === "RATE_LIMITED") return "انتظر ٣٠ ثانية قبل إعادة التجربة. إذا تكرر الرفض، راجع حصة الخدمة.";
  if (channel === "gemini" && Object.hasOwn(geminiFailures, code)) return geminiFailures[code];
  if (channel === "n8n" && code === "NOT_CONFIGURED") return "لم يكتمل إعداد قناة إلياس الموقّعة على الخادم.";
  if (channel === "n8n" && code === "AUTH_FAILED") return "رفضت قناة إلياس تفويض مَدار. راجع إعداد القناة الموقّعة.";
  return "لم يصل رد مطابق من الخدمة. لم يتأكد الاتصال.";
}

export default function EliasShortcuts(props: Props) {
  const tools = useContext(EliasToolsContext);
  const hint = channelTarget(window.location.search);
  const [pending, setPending] = useState("");
  const [feedback, setFeedback] = useState<Feedback>();
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => {
    current.current?.abort();
    current.current = null;
  }, []);
  useEffect(() => setFeedback(undefined), [props.text]);

  const intent = ownerIntent(props.text);
  const showGemini = intent.gemini || (!props.text && hint !== "n8n");
  const showN8n = intent.n8n || (!props.text && hint !== "gemini") || feedback?.review === "gemini";
  const identify = intent.login && !intent.link;
  const other = !intent.accounts.length && (intent.link || intent.login) && !intent.gemini && !intent.n8n;
  if (!showGemini && !showN8n && !other && !intent.agents && !intent.execute && !intent.accounts.length) return null;

  async function run(label: string, task: (signal: AbortSignal) => Promise<Feedback>) {
    if (current.current || props.busy) return;
    const controller = new AbortController();
    current.current = controller;
    setPending(label);
    props.setWorking(true);
    setFeedback(undefined);
    const timer = window.setTimeout(() => controller.abort(), 45000);
    try {
      const result = await task(controller.signal);
      if (current.current === controller) setFeedback(result);
    } catch (error) {
      if (current.current !== controller) return;
      if (error instanceof RequestFailure && error.message === "owner") props.onDenied();
      else if (error instanceof RequestFailure && Object.hasOwn(errors, error.message))
        setFeedback({ message: errors[error.message], review: "accounts" });
      else setFeedback({ message: "تعذّر تأكيد الرد. حاول مرة أخرى عند استقرار الاتصال." });
    } finally {
      window.clearTimeout(timer);
      if (current.current === controller) {
        current.current = null;
        props.setWorking(false);
        setPending("");
      }
    }
  }

  function verify(provider: Channel) {
    return run(provider, async signal => {
      const result = await verifyChannel(provider, signal);
      if (!result.ok) return { message: reason(provider, result.code), review: provider };
      return {
        ok: true,
        message: provider === "gemini" ? "وصل رد مطابق من جيميني مباشرة إلى مَدار."
          : "ردّ إلياس عبر قناة n8n الموقّعة. رقم الإيصال " + result.receipt,
      };
    });
  }

  return <section aria-label="إجراءات مباشرة" className="space-y-2 rounded-2xl border border-slate-700/80 p-2 text-[13px] leading-5">
    {(showGemini || showN8n) && <p className="px-1 text-slate-300">
      عند اختيار تجربة، نرسل نصًا تجريبيًا فقط دون محادثتك. قد يُحتسب طلب واحد على الخدمة.
    </p>}
    {!!intent.accounts.length && !identify && <p className="px-1 text-slate-300">
      يفتح الزر موافقة الجهة على القراءة فقط. يُحفظ الإذن وقد يشمل محتوى الخدمة التي تختارها.
    </p>}
    <div className="flex flex-wrap gap-2">
      {showGemini && <button type="button" disabled={props.busy} className={button} onClick={() => void verify("gemini")}>
        {pending === "gemini" && <LoaderCircle size={15} className="animate-spin" aria-hidden/>}تجربة Gemini مباشرة
      </button>}
      {showN8n && <button type="button" disabled={props.busy} className={button} onClick={() => void verify("n8n")}>
        {pending === "n8n" && <LoaderCircle size={15} className="animate-spin" aria-hidden/>}تجربة إلياس عبر n8n
      </button>}
      {showN8n && props.agentUrl && (intent.n8n || hint === "n8n" || feedback?.review === "n8n") &&
        <a {...serviceLink} href={props.agentUrl}>فتح إلياس في n8n ↗</a>}
      {showGemini && (intent.gemini || hint === "gemini" || feedback?.review === "gemini") &&
        <a {...serviceLink} href="https://aistudio.google.com/projects?hl=ar">فتح مشروع Gemini ↗</a>}
      {intent.accounts.map(({ provider, service, label }) => identify
        ? <a {...serviceLink} key={label} href={login[label]}>فتح {label} ↗</a>
        : <button key={label} type="button" disabled={props.busy} className={button} onClick={() => {
            if (props.hasDraft && !window.confirm("قد تغادر مَدار وتفقد المسودة عند متابعة التفويض. هل تتابع؟")) return;
            void run(label, async signal => {
              const result = await connectService(provider, service, signal);
              signal.throwIfAborted();
              if (result.state === "consent") {
                window.location.assign(result.url);
                return { message: "جارٍ فتح موافقة الجهة…" };
              }
              return { review: "accounts", ok: result.state === "connected",
                message: result.state === "connected" ? label + " مرتبط بالفعل. يمكنك عرض المحتوى من الحسابات."
                  : "راجع الإذن المحفوظ قبل إضافة خدمة أو تجديد الربط." };
            });
          }}>
          {pending === label && <LoaderCircle size={15} className="animate-spin" aria-hidden/>}ربط {label}
        </button>)}
      {(other || feedback?.review === "accounts") &&
        <button type="button" className={button} disabled={props.busy} onClick={e => props.onPanel("permissions", e.currentTarget)}>فتح الحسابات والصلاحيات</button>}
      {(intent.agents || intent.execute) &&
        <button type="button" className={button} disabled={props.busy} onClick={e => props.onPanel("agents", e.currentTarget)}>استدعاء مختص</button>}
      {intent.build && !props.text.startsWith(buildPrefix) && props.text.length + buildPrefix.length < 8000 &&
        <button type="button" className={button} disabled={props.busy} onClick={() => props.onDraft(buildPrefix + "\n" + props.text)}>تجهيز مسودة طلب بناء</button>}
      {intent.execute && tools?.openRequests &&
        <button type="button" className={button} disabled={props.busy} onClick={tools.openRequests}>فتح سجل طلبات التنفيذ</button>}
      {(intent.execute || other) &&
        <button type="button" className={button} disabled={props.busy} onClick={e => props.onPanel("ops", e.currentTarget)}>التنفيذ والمتابعة</button>}
    </div>
    {feedback && <p role="status" className={feedback.ok ? "px-1 text-teal-200" : "px-1 text-amber-200"}>{feedback.message}</p>}
    {props.text.startsWith(buildPrefix) && <p className="px-1 text-slate-300">راجع المسودة ثم اضغط إرسال لطلب الخطة. التنفيذ يحتاج اعتمادًا منفصلًا.</p>}
  </section>;
}
