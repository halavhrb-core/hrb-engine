import { useState, useRef, useEffect } from "react";
import { ArrowRight, Check, ChevronLeft, FileText, Mail, Search } from "lucide-react";
import { MapsService, SnapAccount } from "./EliasServices";
import type { GoogleItem } from "./eliasGoogleAccess";
import {
  accountCall,
  accountTarget,
  consentPage,
  errors,
  previewRows,
  providers,
  readAccount,
  sameConsent,
  RequestFailure,
  services,
  type Account,
  type Provider,
  type Service,
} from "./eliasAccountsApi";

type Props = {
  onDenied: () => void;
  onInsert: (s: string) => void;
  remaining: number;
  hasDraft: boolean;
};
const brands = {
  google: { name: "Google", mail: "Gmail", files: "Drive" },
  microsoft: { name: "Microsoft", mail: "Outlook", files: "OneDrive" },
};
const tint =
  "min-h-11 rounded-xl bg-teal-200 px-3 text-sm font-bold text-slate-950 hover:bg-teal-100 disabled:opacity-60";
const minor =
  "min-h-11 rounded-xl px-2 text-sm font-semibold text-teal-100 hover:bg-slate-700 disabled:opacity-60";

const card = "rounded-2xl border border-slate-700 bg-slate-950/50 p-3";
const muted = "text-xs leading-5 text-slate-300";

export default function EliasAccounts(props: Props) {
  const [returned] = useState(() => {
    const params = new URLSearchParams(location.search);
    return {
      provider: params.get("provider"),
      result: params.get("result"),
      target: accountTarget(location.search),
    };
  });
  useEffect(() => {
    if (
      !returned.result ||
      !(returned.provider === "snapchat" || providers.some((id) => id === returned.provider))
    )
      return;
    const here = new URL(location.href);
    here.searchParams.delete("result");
    here.searchParams.delete("provider");
    here.searchParams.set("connect", "components");
    history.replaceState(history.state, "", here);
  }, [returned]);
  const callback =
    returned.result &&
    (returned.provider === "google" || returned.provider === "microsoft" || returned.provider === "snapchat")
      ? returned.provider
      : null;
  const target = callback ?? returned.target;
  const preferred = target === "drive" ? "files" : target === "gmail" ? "mail" : undefined;
  const first =
    target === "components" ? undefined : target === "drive" || target === "gmail" ? "google" : target;
  const cards = {
    google: (
      <AccountCard
        {...props}
        id="google"
        priority={first === "google"}
        preferred={preferred}
        result={returned.provider === "google" ? returned.result : null}
      />
    ),
    microsoft: (
      <AccountCard
        {...props}
        id="microsoft"
        priority={first === "microsoft"}
        result={returned.provider === "microsoft" ? returned.result : null}
      />
    ),
    snapchat: (
      <SnapAccount
        onDenied={props.onDenied}
        priority={first === "snapchat"}
        hasDraft={props.hasDraft}
        result={returned.provider === "snapchat" ? returned.result : null}
      />
    ),
    google_maps: <MapsService onInsert={props.onInsert} remaining={props.remaining} />,
  };
  const order: Array<keyof typeof cards> = ["google", "microsoft", "snapchat", "google_maps"];
  if (first) order.unshift(...order.splice(order.indexOf(first), 1));
  return (
    <section aria-label="المكوّنات" className="flex flex-col gap-3 text-sm leading-6">
      {order.map((id) => (
        <div key={id} className="contents">
          {cards[id]}
        </div>
      ))}
    </section>
  );
}

function AccountCard({
  id,
  onDenied,
  onInsert,
  remaining,
  result,
  preferred,
  priority,
  hasDraft,
}: Props & {
  id: Provider;
  priority: boolean;
  result: string | null;
  preferred?: Service;
}) {
  const brand = brands[id];
  const [account, setAccount] = useState<Account | null>(null);
  const [message, report] = useState("");
  const [notice, announce] = useState(result && Object.hasOwn(errors, result) ? errors[result] : "");
  const [show, view] = useState<"disconnect" | null>(null);
  const [busy, pending] = useState("");
  const [active, open] = useState<Service | null>(null);
  const [items, rows] = useState<GoogleItem[]>([]);
  const [chosen, choose] = useState<GoogleItem | null>(null);
  const [query, change] = useState("");
  const [draft, edit] = useState("");
  const request = useRef<AbortController | null>(null);
  const region = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const callback = useRef(result);
  const connected = account?.state === "connected";
  const granted = account?.services ?? [];
  function reset() {
    open(null);
    choose(null);
    rows([]);
    change("");
    edit("");
    view(null);
    report("");
  }
  async function run(
    ...[action, selection]:
      ["list", Service] | ["connect", Service[]] | ["status"] | ["disconnect"] | ["insert"]
  ) {
    if (request.current) return;
    if (action === "connect") {
      if (hasDraft && !window.confirm("ستغادر المحادثة وقد تفقد المسودة. هل تتابع الربط؟")) return;
      announce("");
    }
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    pending(action);
    report("");
    let recheck = false;
    const timeout = window.setTimeout(() => controller.abort(), 35000);
    try {
      if (action === "insert") {
        if (!chosen || !account || !active || !draft.trim() || draft.length > remaining) return;
        const latest = readAccount(await accountCall(id, { action: "status" }, signal));
        if (request.current !== controller || signal.aborted) return;
        if (!sameConsent(account, latest, active)) {
          reset();
          setAccount(latest);
          announce(errors.changed);
          return;
        }
        onInsert(draft.trim());
        return;
      }
      const response = await accountCall(
        id,
        action === "connect"
          ? { action, services: selection }
          : action === "list"
            ? {
                action,
                service: selection,
                query: query.trim(),
                version: account!.version!,
              }
            : action === "disconnect"
              ? { action, version: account!.version! }
              : { action },
        signal,
      );
      if (request.current !== controller || signal.aborted) return;
      if (action === "connect") {
        window.location.assign(consentPage(id, response.url, selection));
      } else if (action === "list") {
        rows(previewRows(response.items));
        open(selection);
        choose(null);
      } else {
        const checked = readAccount(response);
        if (action === "disconnect" && checked.state !== "disconnected") throw new RequestFailure("changed");
        setAccount(checked);
        last.current = Date.now();
        if (action === "disconnect") {
          reset();
          announce("فُصل الحساب وحُذف التفويض المحفوظ من مَدار.");
        } else {
          if (
            account &&
            (account.version !== checked.version ||
              account.email !== checked.email ||
              account.state !== checked.state ||
              account.services?.join() !== checked.services?.join())
          ) {
            reset();
            announce("");
          }
          if (active && !checked.services?.includes(active)) reset();
          if (checked.state === "connected" && callback.current === "linked")
            announce("تم الربط وحُفظ في حسابك.");
          if (checked.state === "connected" && callback.current === "partial")
            announce("حُفظت الخدمات التي وافقت عليها فقط.");
          if (checked.state === "disconnected" && (callback.current === "partial" || callback.current === "linked"))
            announce("لم نجد إذنًا محفوظًا لهذا الحساب. يمكنك الربط مجددًا.");
          callback.current = null;
        }
      }
    } catch (error) {
      if (request.current !== controller) return;
      const code = error instanceof RequestFailure ? error.message : "temporary";
      if (code === "owner") {
        reset();
        setAccount(null);
        onDenied();
        return;
      }
      if (code === "changed" && action !== "status") {
        reset();
        setAccount(null);
        recheck = true;
        return;
      }
      if (action === "status" || action === "insert" || code === "unavailable") {
        reset();
        if (action !== "status" || !callback.current) announce("");
        setAccount({
          state: code === "unavailable" ? "unavailable" : "temporary",
        });
      } else {
        if ((code === "expired" || code === "blocked") && granted.length) {
          reset();
          announce("");
          setAccount((prev) => (prev ? { ...prev, state: code } : null));
          return;
        }
        if (action === "list") {
          rows([]);
          choose(null);
          edit("");
        }
        report(errors[code] ?? errors.temporary);
      }
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        pending("");
        if (recheck) {
          await run("status");
          announce(errors.changed);
        }
      }
    }
  }

  const check = useRef(() => {});
  check.current = () => {
    if (!document.hidden && Date.now() - last.current > 1200) void run("status");
  };
  useEffect(() => {
    function refresh() {
      check.current();
    }
    function visibility() {
      if (document.hidden) leave();
      else refresh();
    }
    function leave() {
      request.current?.abort();
      request.current = null;
      reset();
      setAccount(null);
      pending("");
      announce("");
      last.current = 0;
    }
    refresh();
    window.addEventListener("pageshow", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leave);
    return () => {
      request.current?.abort();
      request.current = null;
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leave);
    };
  }, [id]);
  useEffect(() => {
    if (active || show) region.current?.scrollIntoView({ block: "nearest" });
  }, [active, show, chosen]);

  const returning = !!result && !!account;
  useEffect(() => {
    if (returning) region.current?.scrollIntoView({ block: "nearest" });
  }, [returning]);

  const problem = message;
  const note = problem && (
    <p className="mt-2 text-sm text-amber-200" role="alert">
      {problem}
    </p>
  );
  if (active && connected)
    return (
      <div ref={region} className={card + " scroll-mt-16 space-y-3"}>
        <button
          type="button"
          className={minor}
          disabled={!!busy}
          onClick={() => (chosen ? choose(null) : reset())}
        >
          <ArrowRight className="inline" size={17} /> رجوع
        </button>
        <p className="text-sm font-bold">
          {brand[active]} · <bdi>{account.email}</bdi>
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
                disabled={!!busy}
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
              disabled={!!busy || !draft.trim() || draft.length > remaining}
              onClick={() => void run("insert")}
            >
              {busy === "insert" ? "جارٍ التحقق من الحساب…" : "إضافة إلى المسودة"}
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
                placeholder={active === "mail" ? "ابحث في البريد" : "ابحث باسم الملف"}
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
              {active === "mail"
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
                    {active === "mail" ? item.detail : "اسم الملف ورابطه عند توفره"}
                  </bdi>
                </button>
              ))
            )}
          </>
        )}

        {note}
      </div>
    );
  const unavailable = account?.state === "unavailable";
  const reconnect = account?.state === "expired" || account?.state === "blocked";
  const currentService = granted.length === 1 ? brand[granted[0]] : null;
  const otherService = granted[0] === "mail" ? brand.files : brand.mail;
  const requested = preferred ? [preferred, ...services.filter((s) => s !== preferred)] : services;
  if (unavailable)
    return (
      <div
        ref={region}
        data-owner-account={id}
        className={(priority || result ? card : "order-last px-1") + " text-xs leading-5 text-slate-300"}
      >
        <span role="status">
          <bdi>{brand.mail}</bdi> و<bdi>{brand.files}</bdi> · الربط غير متاح حاليًا في مَدار.
        </span>
      </div>
    );
  const allowLink = account?.state === "disconnected" || reconnect || (connected && currentService);
  return (
    <div ref={region} data-owner-account={id} className={card + " scroll-mt-16"}>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-800 font-bold text-teal-100"
          aria-hidden
        >
          {id === "google" ? (
            "G"
          ) : (
            <span className="grid size-4 grid-cols-2 gap-0.5">
              {[0, 1, 2, 3].map((key) => (
                <span className="bg-teal-200" key={key} />
              ))}
            </span>
          )}
        </span>
        <h5 dir="ltr" className="font-bold text-white">
          {brand.name}
        </h5>
        {connected && (
          <span className="flex items-center gap-1 text-xs text-teal-200">
            <Check size={15} aria-hidden />
            متصل
          </span>
        )}
        {account?.email && !show && (
          <button
            type="button"
            className="ms-auto min-h-11 px-1 text-xs text-slate-300 underline underline-offset-4"
            disabled={!!busy}
            onClick={() => {
              view("disconnect");
              report("");
              announce("");
            }}
          >
            فصل الحساب
          </button>
        )}
      </div>
      {account?.email && (
        <bdi dir="ltr" className="block break-all text-right text-xs leading-5 text-slate-300">
          {account.email}
        </bdi>
      )}
      {!account && (
        <p role="status" className={muted}>
          جارٍ تحميل الحساب…
        </p>
      )}
      {notice && (
        <p role="status" className="pt-1 text-teal-100">
          {notice}
        </p>
      )}
      {!show && account && (
        <>
          {account.state === "temporary" && (
            <div className="mt-2">
              <p className={muted}>{errors.temporary}</p>
              <button
                className={minor + " bg-slate-800"}
                type="button"
                disabled={!!busy}
                onClick={() => void run("status")}
              >
                إعادة المحاولة
              </button>
            </div>
          )}
          {connected &&
            requested
              .filter((service) => granted.includes(service))
              .map((service) => (
                <button
                  key={service}
                  type="button"
                  disabled={!!busy}
                  onClick={() => void run("list", service)}
                  className="mt-2 flex min-h-12 w-full items-center gap-2 rounded-xl bg-slate-800 px-3 text-start font-semibold text-teal-100 hover:bg-slate-700"
                >
                  {service === "mail" ? <Mail size={18} aria-hidden /> : <FileText size={18} aria-hidden />}
                  <span>
                    {service === "mail" ? "عرض البريد" : "عرض الملفات"} · <bdi>{brand[service]}</bdi>
                  </span>
                  <ChevronLeft size={17} className="ms-auto" aria-hidden />
                </button>
              ))}
          {allowLink && (
            <fieldset disabled={!!busy} className="mt-2 grid min-w-0 gap-2">
              {reconnect && <p className="text-amber-200">{errors[account.state]}</p>}
              <p className={muted}>
                للقراءة فقط، وقد يشمل الإذن المحتوى. يحفظ مَدار الإذن مشفّرًا ويجدّده تلقائيًا. لا إرسال أو تعديل
                أو حذف.
              </p>
              {reconnect ? (
                <button type="button" className={tint} onClick={() => void run("connect", granted)}>
                  {currentService ? "تجديد " + currentService + " فقط" : "تجديد البريد والملفات معًا"}
                </button>
              ) : connected ? (
                <button type="button" className={tint} onClick={() => void run("connect", services)}>
                  إضافة {otherService} إلى الحساب
                </button>
              ) : (
                <>
                  {!granted.length &&
                    requested.map((service) => (
                      <button
                        key={service}
                        type="button"
                        className={
                          (preferred === service ? tint : minor + " bg-slate-800") +
                          " flex w-full items-center gap-2 px-3 text-start"
                        }
                        onClick={() => void run("connect", [service])}
                      >
                        {service === "mail" ? (
                          <Mail size={18} aria-hidden />
                        ) : (
                          <FileText size={18} aria-hidden />
                        )}
                        <span>
                          ربط <bdi>{brand[service]}</bdi> فقط
                        </span>
                        <ChevronLeft size={17} className="ms-auto" aria-hidden />
                      </button>
                    ))}
                  <button
                    type="button"
                    className={preferred ? minor + " border border-teal-200/30" : tint}
                    onClick={() => void run("connect", services)}
                  >
                    ربط البريد والملفات معًا
                  </button>
                </>
              )}
              {busy === "connect" && <p role="status">جارٍ فتح {brand.name}…</p>}
            </fieldset>
          )}
        </>
      )}
      {show === "disconnect" && (
        <>
          <p className="py-2">
            هل تفصل الحساب عن إلياس؟ سيُحذف التفويض المحفوظ من مَدار. لإلغاء الإذن لدى الجهة أيضًا، راجع أذونات
            حسابك لديها.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="min-h-11 rounded-xl bg-red-950 px-3 text-red-100"
              disabled={!!busy}
              onClick={() => void run("disconnect")}
            >
              تأكيد الفصل
            </button>
            <button type="button" className={minor} onClick={reset} disabled={!!busy}>
              إلغاء
            </button>
          </div>
        </>
      )}
      {busy === "list" && <p role="status">جارٍ القراءة…</p>}
      {note}
    </div>
  );
}
