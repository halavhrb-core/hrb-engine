import {
  JOURNEY_OUTBOX_LIMIT,
  JOURNEY_OUTBOX_STORAGE_KEY,
  restoreJourneyOutbox,
  serializeJourneyOutbox,
  type JourneyEventType as EventType,
  type JourneyPageCode as PageCode,
  type JourneyPendingEvent as PendingEvent,
  type JourneyReasonCode as ReasonCode,
} from "./journeyOutbox";

const headings = new Map<string, PageCode>([
  ["التسجيل بالكاميرا", "CAMERA_SCAN"],
  ["تعريف العنصر من الملصق", "SCAN_DRAFT"],
  ["هوية المؤسسة", "BUSINESS_IDENTITY"],
  ["مراجعة المالك لمسودات العناصر", "OWNER_REVIEW"],
  ["أجهزتك وجلساتك النشطة", "SESSION_SECURITY"],
  ["حالة التجهيز", "STATUS_REVIEW"],
]);
const pageCodes = new Set<PageCode>(["ONBOARDING_HOME", ...headings.values()]);

let active: { visitId: string; pageCode: PageCode; sequence: number; blocked: boolean } | null = null;
const pending: PendingEvent[] = (() => {
  try { return restoreJourneyOutbox(window.sessionStorage.getItem(JOURNEY_OUTBOX_STORAGE_KEY)); }
  catch { return []; }
})();
const durableVisits = new Set(pending.map(event => event.visitId));
let pumping = false;
let retryTimer: number | null = null;
let retryAttempt = 0;

function persistPending() {
  try {
    const durable = pending.filter(event => durableVisits.has(event.visitId) && event.sequence >= 2).slice(0, JOURNEY_OUTBOX_LIMIT);
    if (durable.length) window.sessionStorage.setItem(JOURNEY_OUTBOX_STORAGE_KEY, serializeJourneyOutbox(durable));
    else window.sessionStorage.removeItem(JOURNEY_OUTBOX_STORAGE_KEY);
  } catch {
    // Storage denial/quota never bypasses ordered in-memory delivery.
  }
}

function discardVisit(visitId: string) {
  for (let index = pending.length - 1; index >= 0; index--) {
    if (pending[index].visitId === visitId) pending.splice(index, 1);
  }
  durableVisits.delete(visitId);
  persistPending();
}

function scheduleRetry() {
  if (retryTimer !== null) return;
  const delay = Math.min(30_000, 1_000 * 2 ** Math.min(retryAttempt, 5));
  retryAttempt += 1;
  retryTimer = window.setTimeout(() => { retryTimer = null; void pump(); }, delay);
}

async function pump() {
  if (pumping || !pending.length) return;
  pumping = true;
  try {
    while (pending.length) {
      let response: Response;
      try {
        response = await fetch("/api/onboarding/journey-events", {
          method: "POST", credentials: "same-origin", keepalive: true,
          headers: { "content-type": "application/json" }, body: JSON.stringify(pending[0]),
        });
      } catch {
        scheduleRetry(); return;
      }
      if (response.ok) {
        const recorded = pending.shift();
        if (recorded?.eventType === "STARTED") durableVisits.add(recorded.visitId);
        persistPending(); retryAttempt = 0;
        document.dispatchEvent(new Event("hrb:onboarding-journey-recorded"));
        continue;
      }
      // Never carry an anonymous/pre-login visit into a later signed-in scope.
      // Other failures keep the exact head event so later sequences cannot pass it.
      if (response.status === 401) {
        const rejectedVisit = pending[0].visitId;
        discardVisit(rejectedVisit);
        retryAttempt = 0; continue;
      }
      if (response.status === 400 || response.status === 409) {
        const rejectedVisit = pending[0].visitId;
        discardVisit(rejectedVisit);
        retryAttempt = 0; continue;
      }
      scheduleRetry(); return;
    }
  } finally {
    pumping = false;
  }
}

function transmit(eventType: EventType, reasonCode: ReasonCode | null = null) {
  if (!active) return;
  pending.push({
    visitId: active.visitId, pageCode: active.pageCode,
    sequence: ++active.sequence, eventType, reasonCode,
  });
  persistPending();
  void pump();
}

function start(pageCode: PageCode) {
  active = { visitId: crypto.randomUUID(), pageCode, sequence: 0, blocked: false };
  transmit("STARTED");
}

function select(pageCode: PageCode) {
  if (active?.pageCode === pageCode) {
    if (active.blocked) { active.blocked = false; transmit("RESUMED"); }
    return;
  }
  if (active) transmit("STOPPED", "SECTION_CHANGED");
  start(pageCode);
}

function pageFor(target: EventTarget | null): PageCode | null {
  const section = target instanceof Element ? target.closest("section") : null;
  const heading = section?.querySelector("h2")?.textContent?.trim();
  return heading ? headings.get(heading) ?? null : null;
}

document.addEventListener("focusin", event => { const page = pageFor(event.target); if (page) select(page); });
document.addEventListener("click", event => { const page = pageFor(event.target); if (page) select(page); }, true);
document.addEventListener("hrb:onboarding-section-completed", event => {
  const pageCode = (event as CustomEvent<{ pageCode?: string }>).detail?.pageCode;
  if (!pageCodes.has(pageCode as PageCode)) return;
  if (!active || active.pageCode !== pageCode) select(pageCode as PageCode);
  transmit("COMPLETED"); active = null;
});
window.addEventListener("online", () => { void pump(); });
document.addEventListener("visibilitychange", () => {
  if (document.hidden && active) { transmit("STOPPED", "PAGE_HIDDEN"); active = null; }
});
window.addEventListener("pagehide", () => { if (active) { transmit("STOPPED", "PAGE_HIDDEN"); active = null; } });

const observer = new MutationObserver(records => {
  for (const record of records) for (const node of record.addedNodes) {
    if (!(node instanceof Element)) continue;
    const text = node.textContent ?? "";
    const reason: ReasonCode | null = /لم يُمنح إذن الكاميرا/.test(text) ? "CAMERA_PERMISSION"
      : /تعذر تشغيل الكاميرا|تعذرت قراءة الصورة/.test(text) ? "CAMERA_UNAVAILABLE"
        : node.matches('[role="alert"]') || node.querySelector('[role="alert"]') ? "SERVER_READBACK_ERROR" : null;
    if (reason && active && !active.blocked) { active.blocked = true; transmit("BLOCKED", reason); }
  }
});
observer.observe(document.documentElement, { childList: true, subtree: true });

const boot = new MutationObserver(() => {
  if (!document.querySelector("main.setup header .eyebrow")) return;
  boot.disconnect(); start("ONBOARDING_HOME");
});
boot.observe(document.documentElement, { childList: true, subtree: true });
void pump();
