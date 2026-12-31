import { useEffect, useRef, useState } from "react";
import { Check, Ghost, MapPin } from "lucide-react";
import { accountCall, errors, RequestFailure } from "./eliasAccountsApi";
import { snapConsentPage, snapProfile, type Profile } from "./eliasSnapApi";
import { MapView, mapsBrowserKeyPresent } from "./Map";

const box = "space-y-2 rounded-2xl border border-slate-700 bg-slate-950/50 p-3";
const primary =
  "min-h-11 w-full rounded-xl bg-teal-200 px-3 text-sm font-bold text-slate-950 disabled:opacity-60";
const secondary =
  "min-h-11 rounded-xl px-3 font-semibold text-teal-100 hover:bg-slate-800 disabled:opacity-60";
const muted = "text-xs leading-5 text-slate-300";

type SnapProps = {
  onDenied: () => void;
  result: string | null;
  priority?: boolean;
  hasDraft?: boolean;
};

const blocked = "لم يسمح سناب شات بقراءة هوية الحساب. راجع الإذن لدى سناب شات.";
const linked = "تم التحقق من الحساب وحفظ الربط في مَدار.";

export function SnapAccount({ onDenied, result, priority = false, hasDraft = false }: SnapProps) {
  const [account, set] = useState<Profile>();
  const [busy, pending] = useState("");
  const [confirm, ask] = useState(false);
  const [note, report] = useState(
    result === "blocked" ? blocked : result && Object.hasOwn(errors, result) ? errors[result] : "",
  );
  const returned = useRef(result);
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
      if (action === "status" && returned.current === "linked" && current.state === "connected")
        report(linked);
      if (action === "status" && returned.current === "linked" && current.state === "disconnected")
        report("لم نجد ربطًا محفوظًا لسناب شات. يمكنك المحاولة من جديد.");
      returned.current = null;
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
      returned.current = null;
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
  const canLink = state === "disconnected" || state === "expired" || state === "blocked";
  function connect() {
    if (!canLink || busy) return;
    if (hasDraft && !window.confirm("ستغادر إلياس للموافقة في سناب شات وستفقد مسودتك. هل تريد المتابعة؟"))
      return;
    void run("connect");
  }
  if (state === "unavailable") {
    return (
      <div
        className={muted + (priority || note ? " " + box : " order-last px-1")}
        data-owner-account="snapchat"
        role="status"
      >
        سناب شات · الربط غير متاح حاليًا في مَدار.
        {note && note !== errors.unavailable && note !== linked && <p>{note}</p>}
      </div>
    );
  }
  return (
    <div className={box} data-owner-account="snapchat">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Ghost className="shrink-0 text-teal-200" size={18} aria-hidden />
        <h5 className="font-bold">سناب شات</h5>
        {state === "connected" && (
          <span className="flex items-center gap-1 text-xs text-teal-200">
            <Check size={15} aria-hidden />
            متصل
          </span>
        )}
        {account?.version && !confirm && (
          <button
            type="button"
            className={secondary + " ms-auto text-xs"}
            disabled={!!busy}
            onClick={() => ask(true)}
          >
            {busy === "disconnect" ? "جارٍ الفصل…" : "فصل الحساب"}
          </button>
        )}
      </div>
      <div role="status" className="break-words empty:hidden">
        {busy === "status" ? (
          "جارٍ التحقق…"
        ) : state === "connected" ? (
          <bdi>{account?.displayName}</bdi>
        ) : state && state !== "disconnected" && (!note || note === linked) ? (
          state === "blocked" ? (
            blocked
          ) : (
            errors[state]
          )
        ) : null}
        {note && (note !== linked || state === "connected") && <p className={muted}>{note}</p>}
      </div>
      {state === "temporary" && !confirm && (
        <button
          type="button"
          className={secondary}
          disabled={!!busy}
          onClick={() => {
            report("");
            void run("status");
          }}
        >
          إعادة المحاولة
        </button>
      )}
      {canLink && !confirm && (
        <>
          <p className={muted}>هوية الحساب واسم العرض فقط. لا وصول للمحادثات ولا نشر أو إعلانات.</p>
          <button type="button" className={primary} disabled={!!busy} onClick={connect}>
            {busy === "connect"
              ? "جارٍ فتح سناب شات…"
              : state === "disconnected"
                ? "ربط حساب سناب شات"
                : "تجديد إذن سناب شات"}
          </button>
        </>
      )}
      {account?.version && confirm && (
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
      )}
    </div>
  );
}

// A Maps Platform key belongs to Madar. Loading a map is never personal consent.
export function MapsService({
  onInsert,
  remaining = 0,
}: {
  onInsert?: (text: string) => void;
  remaining?: number;
}) {
  const [open, show] = useState(false);
  const [ready, setReady] = useState(false);
  const [point, select] = useState("");
  const mapBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) mapBox.current?.scrollIntoView({ block: "nearest" });
  }, [open, ready, point]);
  const release = useRef<(() => void) | null>(null);
  function resetSelection() {
    release.current?.();
    release.current = null;
    select("");
    setReady(false);
  }
  function close() {
    resetSelection();
    show(false);
  }
  useEffect(() => {
    function hide() {
      if (document.hidden) close();
    }
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", close);
    return () => {
      release.current?.();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", close);
    };
  }, []);
  function enableSelection(map: google.maps.Map) {
    release.current?.();
    select("");
    if (typeof map.addListener !== "function") return;
    const label = document.createElement("span");
    label.textContent = "النقطة المختارة";
    label.dir = "rtl";
    label.style.color = "#0f172a";
    const popup = window.google?.maps?.InfoWindow
      ? new window.google.maps.InfoWindow({
          content: label,
          disableAutoPan: true,
        })
      : null;
    const dismiss = popup?.addListener("closeclick", () => select(""));
    const click = map.addListener("click", ({ latLng }: google.maps.MapMouseEvent) => {
      if (!latLng) return;
      const lat = latLng.lat(),
        lng = latLng.lng();
      if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) return;
      select(lat.toFixed(5) + ", " + lng.toFixed(5));
      popup?.setPosition(latLng);
      popup?.open({ map, shouldFocus: false });
    });
    release.current = () => {
      click.remove();
      dismiss?.remove();
      popup?.close();
    };
    setReady(true);
  }
  const text = "إحداثيات النقطة المختارة " + point;
  const fits = text.length <= remaining;
  return (
    <div ref={mapBox} className={box + " scroll-mt-16"} data-owner-service="google_maps">
      <div className="flex items-center gap-2">
        <MapPin size={20} aria-hidden className="text-teal-200" />
        <h5 className="font-bold">خرائط Google</h5>
        <span className={muted}>خدمة مَدار</span>
      </div>
      <p className={muted}>حدّد نقطة وأضفها للمسودة دون مشاركة موقع جهازك.</p>
      {mapsBrowserKeyPresent ? (
        <>
          <button
            type="button"
            aria-expanded={open}
            className={open ? secondary : primary}
            onClick={() => (open ? close() : show(true))}
          >
            {open ? "إغلاق الخريطة" : "اختيار موقع على الخريطة"}
          </button>
          {open && (
            <MapView
              className="h-[min(44dvh,22rem)] w-full overflow-hidden rounded-xl text-foreground"
              onMapReady={enableSelection}
              onMapUnavailable={resetSelection}
            />
          )}
          {open && ready && (
            <div className="space-y-2">
              <p role="status" className={muted}>
                {point ? (
                  <>
                    خط العرض والطول ·{" "}
                    <bdi dir="ltr" className="select-all text-sm text-white">
                      {point}
                    </bdi>
                  </>
                ) : (
                  "اضغط على نقطة في الخريطة لمعاينة إحداثياتها."
                )}
              </p>
              {point &&
                onInsert &&
                (fits ? (
                  <button
                    type="button"
                    className={primary}
                    onClick={() => {
                      close();
                      onInsert(text);
                    }}
                  >
                    إدراج الإحداثيات في المسودة
                  </button>
                ) : (
                  <p className={muted}>اختصر المسودة لإضافة الإحداثيات.</p>
                ))}
            </div>
          )}
        </>
      ) : (
        <p role="status" className="text-amber-200">
          الخرائط غير مهيأة في هذه النسخة من مَدار.
        </p>
      )}
    </div>
  );
}
