import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check, FileText, LoaderCircle, Mail, Search, Sparkles } from "lucide-react";
import {
  connectGoogle,
  GoogleAccessError,
  loadGoogleIdentity,
  type GoogleGrant,
  type GoogleItem,
  type GoogleService,
} from "./eliasGoogleAccess";
import {
  disconnectLink, LinkError, listLinkedItems, readLink, startLink, type GoogleLink,
} from "./eliasGoogleLink";

type Session = { grant: GoogleGrant; checked: number };
type Sessions = Partial<Record<GoogleService, Session>>;
type Check = { ok: boolean; title: string; receipt?: string; time?: string };
type State = {
  sessions: Sessions;
  set: (service: GoogleService, grant?: GoogleGrant) => void;
  check?: Check;
  saveCheck: (data?: Check) => void;
};
const GoogleContext = createContext<State | null>(null);
const services = ["gmail", "drive"] as const;
const label = { gmail: "Gmail", drive: "Drive" };
const browse = { gmail: "عرض الرسائل", drive: "عرض الملفات" };
const tint =
  "min-h-11 rounded-xl bg-teal-200 px-3 text-sm font-bold text-slate-950 hover:bg-teal-100 disabled:opacity-60";
const minor =
  "min-h-11 rounded-xl px-2 text-sm font-semibold text-teal-100 hover:bg-slate-700 disabled:opacity-60";
const time = (value: number) =>
  new Intl.DateTimeFormat("ar-SA", { hour: "numeric", minute: "2-digit" }).format(value);

// Only the explicitly temporary fallback has browser-held grants.
export function GoogleSessionProvider({ children }: { children: ReactNode }) {
  const [sessions, show] = useState<Sessions>({});
  const [check, saveCheck] = useState<Check>();
  const live = useRef<Sessions>({});
  function set(service: GoogleService, grant?: GoogleGrant) {
    live.current[service]?.grant.close();
    const next = { ...live.current };
    if (grant) next[service] = { grant, checked: Date.now() };
    else delete next[service];
    live.current = next;
    show(next);
  }
  useEffect(() => {
    function clear() {
      for (const service of services) live.current[service]?.grant.close();
      live.current = {};
    }
    function leave() {
      clear();
      show({});
      saveCheck(undefined);
    }
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      clear();
    };
  }, []);
  useEffect(() => {
    const timers: number[] = [];
    function expire() {
      for (const id of services) {
        const current = live.current[id];
        if (current && current.grant.expiresAt <= Date.now()) set(id);
      }
    }
    for (const id of services) {
      const item = sessions[id];
      if (item) timers.push(window.setTimeout(expire, Math.max(0, item.grant.expiresAt - Date.now()) + 10));
    }
    document.addEventListener("visibilitychange", expire);
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      document.removeEventListener("visibilitychange", expire);
    };
  }, [sessions]);
  return <GoogleContext.Provider value={{ sessions, set, check, saveCheck }}>{children}</GoogleContext.Provider>;
}

class Denied extends Error {}
async function ownerRead(signal: AbortSignal) {
  const r = await fetch("/api/auth/owner/google/config", {
    credentials: "same-origin",
    mode: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (r.status === 401 || r.status === 403) throw new Denied();
  if (!r.ok) throw new Error();
  const data = await r.json();
  if (
    data?.configured !== true ||
    typeof data.clientId !== "string" ||
    !/^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(data.clientId)
  )
    throw new GoogleAccessError("ربط Google غير مهيّأ لحساب المالك في مَدار.");
  return data.clientId as string;
}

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
  if (response.status === 401 || (response.status === 403 && data?.error !== "ORIGIN_DENIED")) throw new Denied();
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
type Action = GoogleService | "ai" | "list" | "start" | "disconnect";

// Never infer a successful connection from a redirect query string.
function redirectNotice() {
  if (typeof window === "undefined") return "";
  switch (new URLSearchParams(window.location.search).get("googleLink")) {
    case "denied": return "ألغيت الموافقة لدى Google.";
    case "partial": return "لم يكتمل الربط. يلزم السماح بقراءة البريد والملفات معًا.";
    case "expired": return "انتهت مهلة الموافقة. ابدأ الربط مجددًا.";
    case "missing":
    case "retry": return "تعذّر حفظ الربط. راجع أذونات حساب Google ثم أعد المحاولة.";
    default: return "";
  }
}

function deniedAccess(error: unknown) {
  return error instanceof Denied || (error instanceof LinkError && [401, 403].includes(error.status));
}

export default function EliasGoogle(props: Props) {
  const context = useContext(GoogleContext);
  return context ? <GoogleControls {...props} state={context} /> : null;
}
function GoogleControls({ state, onDenied, onInsert, remaining }: Props & { state: State }) {
  const [link, setLink] = useState<GoogleLink>();
  const [clientId, setClientId] = useState("");
  const [retry, update] = useState(0);
  const [problem, report] = useState(redirectNotice);
  const [configIssue, fail] = useState("");
  const [busy, pending] = useState<Action | null>(null);
  const [active, open] = useState<GoogleService | null>(null);
  const [items, results] = useState<GoogleItem[]>([]);
  const [chosen, choose] = useState<GoogleItem | null>(null);
  const [query, change] = useState("");
  const [draft, edit] = useState("");
  const request = useRef<AbortController | null>(null);
  const denied = useRef(onDenied);
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    denied.current = onDenied;
  });
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("googleLink")) {
      url.searchParams.delete("googleLink");
      window.history.replaceState(window.history.state, "", url);
    }
    // iOS may restore an old page from memory when navigating back.
    function hide() {
      reset();
      setLink(undefined);
      setClientId("");
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) update((x) => x + 1);
    }
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    let current = true;
    setClientId("");
    fail("");
    setLink(undefined);
    readLink(controller.signal)
      .then(async (status) => {
        if (!current) return;
        setLink(status);
        if (status.configured) return;
        // A network failure or rejected owner request never enables fallback.
        const id = await ownerRead(controller.signal);
        if (!current) return;
        await loadGoogleIdentity();
        if (current && !controller.signal.aborted) setClientId(id);
        else if (current) fail("انتهت مهلة الاتصال بخدمة Google.");
      })
      .catch((error) => {
        if (!current) return;
        if (deniedAccess(error)) denied.current();
        else fail(error instanceof GoogleAccessError ? error.message : "تعذّر تجهيز ربط Google. حاول مجددًا.");
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      current = false;
      clearTimeout(timeout);
      controller.abort();
      request.current?.abort();
      request.current = null;
    };
  }, [retry]);

  function reset() {
    request.current?.abort();
    request.current = null;
    pending(null);
    report("");
    open(null);
    results([]);
    choose(null);
    change("");
    edit("");
  }
  const temporary = link?.configured === false;
  const email = link?.connected ? link.email : temporary && active ? state.sessions[active]?.grant.email : undefined;
  useEffect(() => {
    if (active && !email) {
      reset();
      report("انتهى الاتصال. أعد الربط مع Google.");
    }
  }, [active, email]);
  useEffect(() => {
    if (active || chosen) region.current?.scrollIntoView({ block: "nearest" });
  }, [active, chosen]);

  async function run(action: Action, service?: GoogleService) {
    if (request.current) return;
    const ctl = new AbortController();
    request.current = ctl;
    const { signal } = ctl;
    report("");
    pending(action);
    const timer = window.setTimeout(
      () => ctl.abort(),
      action === "ai" ? 16000 : action === "gmail" || action === "drive" ? 150000 : 35000,
    );
    try {
      if (action === "ai") {
        state.saveCheck();
        const receipt = await testGemini(signal);
        if (!signal.aborted) state.saveCheck(receipt);
      } else if (action === "start" && link?.configured && !link.connected) {
        const url = await startLink(signal);
        if (!signal.aborted) window.location.assign(url);
      } else if (action === "disconnect" && link?.connected) {
        await disconnectLink(link.version, signal);
        if (!signal.aborted) setLink({ configured: true, connected: false });
      } else if (action === "list" && service) {
        let rows: GoogleItem[];
        if (link?.connected) {
          rows = await listLinkedItems(service, query, link.version, signal);
        } else {
          const existing = temporary && state.sessions[service];
          if (!existing) return;
          if ((await ownerRead(signal)) !== clientId) throw new Denied();
          rows = await existing.grant.list(query.trim(), signal);
        }
        if (!signal.aborted) {
          open(service);
          results(rows);
          choose(null);
        }
      } else if (temporary && (action === "gmail" || action === "drive")) {
        // Keep the popup attached to the original click (including iOS Safari).
        const grant = await connectGoogle(action, clientId, signal);
        try {
          if (signal.aborted) {
            grant.close();
            return;
          }
          if ((await ownerRead(signal)) !== clientId) throw new Denied();
          if (!signal.aborted) state.set(action, grant);
          else grant.close();
        } catch (error) {
          grant.close();
          throw error;
        }
      }
    } catch (error) {
      if (request.current !== ctl) return;
      if (deniedAccess(error)) {
        reset();
        setLink(undefined);
        denied.current();
        return;
      }
      if ((error instanceof LinkError && error.status === 409) || action === "disconnect") {
        reset();
        setLink(undefined);
        update((x) => x + 1);
      }
      if (service && error instanceof GoogleAccessError && error.expired) {
        state.set(service);
        open(null);
        results([]);
        choose(null);
        edit("");
      }
      report(
        error instanceof GoogleAccessError || error instanceof LinkError
          ? error.message : "تعذّر إتمام الفحص. تحقق من الاتصال وأعد المحاولة.",
      );
    } finally {
      clearTimeout(timer);
      if (request.current === ctl) {
        request.current = null;
        pending(null);
      }
    }
  }
  const note = problem && (
    <p role="alert" className="rounded-xl bg-amber-950/50 p-3 text-amber-100">
      {problem}
    </p>
  );
  if (active && email)
    return (
      <div ref={region} className="space-y-3 rounded-2xl border border-slate-600 p-3">
        <button type="button" className={minor} onClick={() => (chosen ? choose(null) : reset())}>
          <ArrowRight className="inline" size={17} /> رجوع
        </button>
        <p className="text-sm font-semibold">
          {label[active]} · <bdi>{email}</bdi>
        </p>
        {chosen ? (
          <>
            <label className="block">
              راجع النص قبل إضافته
              <textarea
                rows={4}
                dir="auto"
                className="mt-2 block w-full rounded-xl bg-slate-950 p-3 text-base text-white"
                value={draft}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
            <p className="text-xs leading-5 text-slate-300">
              احذف أي بيانات خاصة. سيصل النص للوجهة المختارة عند الضغط على سهم الإرسال فقط.
            </p>
            {draft.length > remaining && <p role="alert">اختصر النص ليتسع في المسودة.</p>}
            <button
              type="button"
              className={tint + " w-full"}
              disabled={!draft.trim() || draft.length > remaining}
              onClick={() => onInsert(draft.trim())}
            >
              إضافة إلى المسودة
            </button>
          </>
        ) : (
          <>
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void run("list", active);
              }}
            >
              <input
                type="search"
                aria-label="بحث"
                placeholder={active === "gmail" ? "ابحث في البريد" : "ابحث باسم الملف"}
                maxLength={120}
                value={query}
                onChange={(e) => change(e.target.value)}
                className="min-h-11 min-w-0 flex-1 rounded-xl bg-slate-950 px-3 text-base"
              />
              <button type="submit" className={tint} disabled={!!busy} aria-label="تنفيذ البحث">
                <Search size={18} />
              </button>
            </form>
            <p className="text-xs leading-5 text-slate-300">
              {active === "gmail"
                ? "اختر عنوان الرسالة والمرسل. لا نقرأ متن الرسائل."
                : "اختر اسم الملف ورابطه. لن تتغير صلاحيات مشاركة الملف."}
            </p>
            {busy ? (
              <p role="status">جارٍ البحث…</p>
            ) : !items.length && !problem ? (
              <p>لا توجد نتائج.</p>
            ) : (
              items.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className="block min-h-14 w-full rounded-xl bg-slate-800 p-3 text-start text-sm hover:bg-slate-700"
                  onClick={() => {
                    choose(item);
                    edit(item.text);
                  }}
                >
                  <bdi className="block font-semibold">{item.title}</bdi>
                  <bdi className="block text-xs text-slate-300">
                    {active === "gmail" ? item.detail : "إضافة الاسم والرابط"}
                  </bdi>
                </button>
              ))
            )}
          </>
        )}
        {note}
      </div>
    );
  return (
    <div ref={region} data-testid="elias-google" className="space-y-3 text-sm leading-6">
      <div className="rounded-2xl border border-slate-700 bg-slate-950/55 px-3">
        <h4 className="pt-3 font-bold text-white">ربط حساب Google</h4>
        <p className="pb-2 text-xs leading-5 text-slate-300">
          يسمح الإذن بقراءة البريد والملفات، بما فيها المحتوى. يعرض إلياس العناوين والأسماء عند طلبك فقط.
          لا إرسال أو تعديل أو حذف.
        </p>
        {link?.configured && (link.connected ? (
          <section className="space-y-2 border-t border-slate-700 py-3">
            <p className="break-all text-teal-100" role="status">
              <Check className="inline" size={16} /> الحساب المرتبط · <bdi>{link.email}</bdi>
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={tint} disabled={!!busy} onClick={() => void run("list", "gmail")}>
                <Mail className="inline" size={17} /> {browse.gmail}
              </button>
              <button type="button" className={tint} disabled={!!busy} onClick={() => void run("list", "drive")}>
                <FileText className="inline" size={17} /> {browse.drive}
              </button>
            </div>
            <details>
              <summary className="cursor-pointer py-2 text-teal-200">فصل الحساب</summary>
              <p className="text-xs text-slate-300">
                يزيل الفصل الربط المحفوظ للخدمتين في مَدار. لإلغاء الإذن لدى Google، افتح إدارة الأذونات أدناه.
              </p>
              <button type="button" disabled={!!busy} className={minor} onClick={() => void run("disconnect")}>
                تأكيد فصل الحساب عن مَدار
              </button>
            </details>
          </section>
        ) : (
          <section className="space-y-2 border-t border-slate-700 py-3">
            <p>اختر حسابًا واحدًا للخدمتين. يحفظ مَدار الإذن مشفّرًا ويجدّده تلقائيًا ما دامت Google تسمح بذلك.</p>
            <button type="button" className={tint + " w-full"} disabled={!!busy} onClick={() => void run("start")}>
              ربط Gmail وDrive للقراءة فقط
            </button>
          </section>
        ))}
        {configIssue && (
          <p role="alert" className="text-amber-200">
            {configIssue}{" "}
            <button type="button" className={minor} disabled={!!busy} onClick={() => update((x) => x + 1)}>
              إعادة المحاولة
            </button>
          </p>
        )}
        {!link && !configIssue && <p role="status">جارٍ التحقق من ربط Google…</p>}
        {temporary && (
          <details className="mb-2 border-t border-slate-700">
            <summary className="cursor-pointer py-3 text-amber-100">الربط المستمر غير مهيّأ. عرض الخيار المؤقت</summary>
            <p className="mb-2 text-xs text-slate-300">اربط كل خدمة على حدة لهذه الصفحة فقط. ينتهي الاتصال عند مغادرة الصفحة أو انتهاء الإذن.</p>
            {!clientId && !configIssue && <p role="status">جارٍ تجهيز الربط المؤقت…</p>}
            {services.map((service) => {
              const item = state.sessions[service];
              const Icon = service === "gmail" ? Mail : FileText;
              return (
                <section key={service} className="border-t border-slate-700 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <Icon size={19} className="shrink-0 text-teal-200" aria-hidden />
                      <div>
                        <h5 className="font-bold">{service === "gmail" ? "البريد" : "الملفات"}</h5>
                        <p className="text-xs text-slate-300">
                          {service === "gmail" ? "العناوين والمرسلون" : "الأسماء والروابط"}
                        </p>
                      </div>
                    </div>
                    {item ? (
                      <span className="flex items-center gap-1 text-teal-200">
                        <Check size={16} />
                        متصل
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={tint}
                        disabled={!!busy || !clientId}
                        onClick={() => void run(service)}
                      >
                        {busy === service ? "بانتظار الموافقة…" : "ربط " + label[service]}
                      </button>
                    )}
                  </div>
                  {item && (
                    <>
                      <p className="mt-2 text-xs text-teal-100">
                        <bdi>{item.grant.email}</bdi> · تحقّقنا {time(item.checked)}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={!!busy || !clientId}
                          className={tint}
                          onClick={() => void run("list", service)}
                        >
                          {browse[service]}
                        </button>
                        <button
                          type="button"
                          disabled={!!busy}
                          className={minor}
                          onClick={() => {
                            reset();
                            state.set(service);
                          }}
                        >
                          فصل الجلسة
                        </button>
                      </div>
                    </>
                  )}
                </section>
              );
            })}
          </details>
        )}
        {busy && busy !== "ai" && (
          <div role="status" className="flex items-center gap-2 text-teal-100">
            <LoaderCircle size={17} className="animate-spin" />{" "}
            {busy === "list" ? "جارٍ القراءة…" : busy === "disconnect" ? "جارٍ الفصل…" : "بانتظار Google…"}
            {busy !== "disconnect" && (
              <button type="button" className={minor} onClick={reset}>
                إلغاء
              </button>
            )}
          </div>
        )}
        {note}
        <p className="pb-3 pt-1 text-xs leading-5 text-slate-300">
          <a
            className="text-teal-200 underline"
            href="https://myaccount.google.com/connections?hl=ar"
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
          >
            إدارة أذونات Google
          </a>
        </p>
      </div>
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
            onClick={() => void run("ai")}
          >
            {busy === "ai" ? "جارٍ الفحص…" : "فحص Gemini"}
          </button>
        </div>
        <p className="mt-1 text-xs leading-5 text-slate-300">
          يفحص الوصول إلى معلومات النموذج دون إرسال محادثتك.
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
