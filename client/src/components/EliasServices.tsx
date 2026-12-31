import { useEffect, useRef, useState } from "react";
import { Check, Ghost, MapPin, RefreshCw } from "lucide-react";
import { accountCall, errors, RequestFailure } from "./eliasAccountsApi";
import { snapConsentPage, snapProfile, type Profile } from "./eliasSnapApi";
import { MapView, mapsBrowserKeyPresent } from "./Map";

const box = "space-y-2 rounded-2xl border border-slate-700 bg-slate-950/50 p-3";
const primary =
  "min-h-11 w-full rounded-xl bg-teal-200 px-3 text-sm font-bold text-slate-950 disabled:opacity-60";
const secondary =
  "min-h-11 rounded-xl px-3 font-semibold text-teal-100 hover:bg-slate-800 disabled:opacity-60";
const muted = "text-xs leading-5 text-slate-300";

export function SnapAccount({ onDenied, result }: { onDenied: () => void; result: string | null }) {
  const [account, set] = useState<Profile>();
  const [busy, pending] = useState("");
  const [confirm, ask] = useState(false);
  const [note, report] = useState(result && Object.hasOwn(errors, result) ? errors[result] : "");
  const request = useRef<AbortController | null>(null);
  const onLost = useRef(onDenied);
  onLost.current = onDenied;
  async function run(action: "connect" | "disconnect" | "status") {
    if (request.current || (action === "disconnect" && !account?.version)) return;
    const controller = new AbortController();
    request.current = controller;
    pending(action);
    ask(false);
    if (action !== "status") report("");
    const timer = window.setTimeout(() => controller.abort(), 30000);
    try {
      const body = action === "disconnect" ? ({ action, version: account!.version! } as const) : { action };
      const data = await accountCall("snapchat", body, controller.signal);
      if (controller.signal.aborted || controller !== request.current) return;
      if (action === "connect") {
        window.location.assign(snapConsentPage(data.url));
        return;
      }
      const current = snapProfile(data);
      if (action === "disconnect" && current.state !== "disconnected") throw new RequestFailure("changed");
      set(current);
      if (action === "disconnect") report("فُصل سناب شات عن مَدار.");
    } catch (e) {
      if (request.current !== controller) return;
      const reason = e instanceof RequestFailure ? e.message : "temporary";
      if (reason === "owner") {
        set(undefined);
        onLost.current();
        return;
      }
      set({ state: reason === "unavailable" ? "unavailable" : "temporary" });
      if (reason === "changed") report(errors.changed);
    } finally {
      clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        pending("");
      }
    }
  }
  useEffect(() => {
    function hide() {
      request.current?.abort();
      request.current = null;
      set(undefined);
      pending("");
      ask(false);
      report("");
    }
    function refresh() {
      if (!document.hidden) void run("status");
    }
    function visibility() {
      if (document.hidden) hide();
      else refresh();
    }
    refresh();
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      request.current?.abort();
      request.current = null;
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  const state = account?.state;
  return (
    <div className={box} data-owner-account="snapchat">
      <div className="flex items-center gap-2">
        <Ghost className="text-teal-200" size={20} aria-hidden />
        <h5 className="font-bold">سناب شات</h5>
        {state === "connected" && (
          <span className="flex items-center gap-1 text-xs text-teal-200">
            <Check size={15} aria-hidden />
            متصل
          </span>
        )}
        <button
          type="button"
          className={secondary + " ms-auto"}
          aria-label="تحديث سناب شات"
          disabled={!!busy}
          onClick={() => {
            report("");
            void run("status");
          }}
        >
          <RefreshCw size={16} aria-hidden />
        </button>
      </div>
      <p className={muted}>هوية الحساب واسم العرض فقط. لا وصول للمحادثات ولا نشر أو إعلانات.</p>
      <div role="status" className="break-words">
        {busy === "status" ? (
          "جارٍ التحقق…"
        ) : state === "connected" ? (
          <bdi>{account?.displayName}</bdi>
        ) : state === "unavailable" ? (
          <p className="text-amber-200">لم يكتمل تفعيل سناب شات في مَدار. لا يلزم تسجيل الدخول الآن.</p>
        ) : state && state !== "disconnected" ? (
          errors[state]
        ) : null}
        {note && <p>{note}</p>}
      </div>
      {(state === "disconnected" || state === "expired" || state === "blocked") && !confirm && (
        <button type="button" className={primary} disabled={!!busy} onClick={() => void run("connect")}>
          {busy === "connect"
            ? "جارٍ فتح سناب شات…"
            : state === "disconnected"
              ? "ربط حساب سناب شات"
              : "تجديد إذن سناب شات"}
        </button>
      )}
      {account?.version &&
        (confirm ? (
          <div>
            <p>هل تحذف إذن سناب شات المحفوظ في مَدار؟</p>
            <button
              type="button"
              className={secondary + " text-red-200"}
              onClick={() => void run("disconnect")}
            >
              تأكيد الفصل
            </button>
            <button type="button" className={secondary} onClick={() => ask(false)}>
              إلغاء
            </button>
          </div>
        ) : (
          <button type="button" className={secondary} disabled={!!busy} onClick={() => ask(true)}>
            فصل الحساب
          </button>
        ))}
    </div>
  );
}

// A Maps Platform key belongs to Madar. Loading a map is never personal consent.
export function MapsService() {
  const [open, show] = useState(false);
  return (
    <div className={box} data-owner-service="google_maps">
      <div className="flex items-center gap-2">
        <MapPin size={20} aria-hidden className="text-teal-200" />
        <h5 className="font-bold">خرائط Google</h5>
        <span className={muted}>خدمة مَدار</span>
      </div>
      <p className={muted}>اعرض الخريطة داخل إلياس. لا نطلب موقع جهازك أو أماكنك المحفوظة في حساب Google.</p>
      {mapsBrowserKeyPresent ? (
        <>
          <button
            type="button"
            aria-expanded={open}
            className={open ? secondary : primary}
            onClick={() => show(!open)}
          >
            {open ? "إغلاق الخريطة" : "عرض الخريطة داخل إلياس"}
          </button>
          {open && <MapView className="h-96 w-full overflow-hidden rounded-xl text-foreground" />}
        </>
      ) : (
        <p role="status" className="text-amber-200">
          الخرائط غير مهيأة في هذه النسخة من مَدار.
        </p>
      )}
    </div>
  );
}
