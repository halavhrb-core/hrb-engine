import EliasAccounts from "./EliasAccounts";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Sparkles } from "lucide-react";

type Check = { ok: boolean; review?: boolean; title: string; receipt?: string; time?: string };
type State = {
  check?: Check;
  saveCheck: (data?: Check) => void;
};
const GoogleContext = createContext<State | null>(null);
const minor =
  "min-h-11 rounded-xl px-2 text-sm font-semibold text-teal-100 hover:bg-slate-700 disabled:opacity-60";
const time = (value: number) =>
  new Intl.DateTimeFormat("ar-SA", { hour: "numeric", minute: "2-digit" }).format(value);

// Only the Gemini check receipt outlives the sheet. No Google tokens in React.
export function GoogleSessionProvider({ children }: { children: ReactNode }) {
  const [check, saveCheck] = useState<Check>();
  useEffect(() => {
    const clear = () => saveCheck(undefined);
    window.addEventListener("pagehide", clear);
    return () => window.removeEventListener("pagehide", clear);
  }, []);
  return <GoogleContext.Provider value={{ check, saveCheck }}>{children}</GoogleContext.Provider>;
}

class Denied extends Error {}

export const geminiFailures: Record<string, string> = {
  AUTH_FAILED: "تعذّر التحقق من هوية خادم مَدار لدى Gemini. يلزم فحص مفتاح الخدمة.",
  ACCESS_DENIED: "لم تمنح Google خادم مَدار إذن فحص النموذج. راجع صلاحية المشروع في استوديو Google.",
  KEY_REJECTED: "رفضت Google مفتاح Gemini. يلزم أن يتحقق مسؤول المشروع من صلاحيته.",
  KEY_REPORTED: "أبلغت Google عن تسرّب مفتاح Gemini. أوقف استخدامه وراجع مسؤول المشروع لاستبداله.",
  KEY_SCOPE: "قيود مفتاح مَدار لا تسمح بخدمة Gemini. راجع الخدمة المسموح بها في إعدادات المفتاح.",
  KEY_SOURCE: "قيود المفتاح تمنع الطلب من خادم مَدار. راجع مصدر الطلب المسموح به.",
  SERVICE_DISABLED: "خدمة Gemini معطّلة للمشروع المستخدم. راجع حالة الخدمة في Google.",
  PROJECT_VERIFICATION: "تطلب Google التحقق من المشروع لاستخدام الخطة المجانية. راجع استوديو Google.",
  PROJECT_BILLING: "تطلب Google مراجعة فوترة المشروع. لم يغيّر إلياس الاشتراك أو يدفع أي مبلغ.",
  PROJECT_RESTRICTED: "أوقفت Google الوصول من هذا المشروع. راجع إشعار المشروع في استوديو Google.",
  LOCATION_UNAVAILABLE: "أفادت Google بأن موقع الطلب غير مدعوم. راجع إتاحة الخدمة قبل تغيير أي إعداد.",
  UNAVAILABLE: "تعذّر فحص النموذج الآن. لا حاجة لإعادة ربط بريدك أو ملفاتك.",
  NOT_CONFIGURED: "لم يكتمل إعداد Gemini على خادم مَدار.",
  MODEL_UNAVAILABLE: "النموذج المحدّد غير متاح. راجع إعداد النموذج.",
  RATE_LIMITED: "تجاوزت الخدمة حد الطلبات. أعد المحاولة لاحقًا.",
  WAIT: "انتظر ٣٠ ثانية بين فحصين.",
  ORIGIN_DENIED: "افتح إلياس من موقع مَدار الرسمي وأعد المحاولة.",
};
async function testGemini(signal: AbortSignal): Promise<Check> {
  const response = await fetch("/api/auth/owner/ai/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    credentials: "same-origin",
    mode: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
  });
  const data = await response.json().catch(() => null);
  if (response.status === 401 || (response.status === 403 && data?.error !== "ORIGIN_DENIED"))
    throw new Denied();
  const when = typeof data?.checkedAt === "string" ? Date.parse(data.checkedAt) : NaN;
  const receipt =
    typeof data?.receipt === "string" &&
    /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(data.receipt) &&
    Number.isFinite(when)
      ? (data.receipt as string)
      : undefined;
  const ok =
    !!receipt &&
    response.ok &&
    data?.verified === true &&
    data?.code === "VERIFIED" &&
    data?.model === "gemini-3.1-flash-lite";
  const code = String(data?.code ?? data?.error);
  return {
    ok,
    review:
      !ok &&
      [
        "AUTH_FAILED",
        "ACCESS_DENIED",
        "KEY_REJECTED",
        "KEY_REPORTED",
        "KEY_SCOPE",
        "KEY_SOURCE",
        "SERVICE_DISABLED",
        "PROJECT_VERIFICATION",
        "PROJECT_BILLING",
        "PROJECT_RESTRICTED",
        "LOCATION_UNAVAILABLE",
      ].includes(code),
    receipt,
    time: receipt ? time(when) : undefined,
    title: ok
      ? "نجح الوصول إلى معلومات نموذج Gemini 3.1 Flash Lite."
      : Object.hasOwn(geminiFailures, code)
        ? geminiFailures[code]
        : "لم يتأكد الوصول إلى النموذج. حاول مرة أخرى.",
  };
}

type Props = { onDenied: () => void; onInsert: (text: string) => void; remaining: number; hasDraft: boolean };
export default function EliasGoogle(props: Props) {
  return (
    <div data-testid="elias-google">
      <EliasAccounts {...props} />
    </div>
  );
}

export function GeminiDiagnostics(props: Pick<Props, "onDenied">) {
  const state = useContext(GoogleContext);
  const [busy, pending] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      current.current?.abort();
      current.current = null;
    },
    [],
  );
  if (!state) return null;
  const { saveCheck } = state;
  async function check() {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    pending(true);
    saveCheck();
    const timer = window.setTimeout(() => controller.abort(), 16000);
    try {
      const result = await testGemini(controller.signal);
      if (current.current === controller) saveCheck(result);
    } catch (e) {
      if (current.current !== controller) return;
      if (e instanceof Denied) props.onDenied();
      else saveCheck({ ok: false, title: "تعذّر فحص Gemini. أعد المحاولة لاحقًا." });
    } finally {
      clearTimeout(timer);
      if (current.current === controller) {
        current.current = null;
        pending(false);
      }
    }
  }
  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-slate-700 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-bold">
            <Sparkles size={18} className="text-teal-200" />
            جيميني
          </span>
          <button
            type="button"
            className={minor + " bg-slate-800 px-3"}
            disabled={!!busy}
            onClick={() => void check()}
          >
            {busy ? "جارٍ الفحص…" : "فحص Gemini"}
          </button>
        </div>
        <p className="mt-1 text-xs leading-5 text-slate-300">
          فحص مستقل عن ربط البريد والملفات. لا تُرسل محادثتك.
        </p>
        {state.check && (
          <div role="status" className={state.check.ok ? "mt-2 text-teal-200" : "mt-2 text-amber-200"}>
            {state.check.title}
            {state.check.review && (
              <a
                className="mt-2 inline-flex min-h-11 items-center rounded-xl bg-slate-800 px-3 text-sm font-bold text-teal-100"
                href="https://aistudio.google.com/projects?hl=ar"
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
              >
                مراجعة المشروع في استوديو Google
              </a>
            )}
            {state.check.receipt && (
              <details>
                <summary className="cursor-pointer py-2">مرجع الفحص · {state.check.time}</summary>
                <bdi className="select-all text-xs">{state.check.receipt}</bdi>
              </details>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
