import EliasAccounts from "./EliasAccounts";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Sparkles } from "lucide-react";

type Check = { ok: boolean; title: string; receipt?: string; time?: string };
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

const failures: Record<string, string> = {
  AUTH_FAILED: "رفضت Google وصول مَدار إلى Gemini. يلزم مراجعة إذن الخدمة في مشروع مَدار.",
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
    receipt,
    time: receipt ? time(when) : undefined,
    title: ok
      ? "نجح الوصول إلى معلومات نموذج Gemini 3.1 Flash Lite."
      : Object.hasOwn(failures, code)
        ? failures[code]
        : "لم يتأكد الوصول إلى النموذج. حاول مرة أخرى.",
  };
}

type Props = { onDenied: () => void; onInsert: (text: string) => void; remaining: number };
export default function EliasGoogle(props: Props) {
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
    <div data-testid="elias-google" className="space-y-3">
      <EliasAccounts {...props} />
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
