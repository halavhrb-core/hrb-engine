type PageCode = "ONBOARDING_HOME" | "CAMERA_SCAN" | "SCAN_DRAFT" | "BUSINESS_IDENTITY" |
  "OWNER_REVIEW" | "SESSION_SECURITY" | "STATUS_REVIEW";
type EventType = "STARTED" | "BLOCKED" | "RESUMED" | "STOPPED";
type ReasonCode = "CAMERA_PERMISSION" | "CAMERA_UNAVAILABLE" | "SERVER_READBACK_ERROR" |
  "SECTION_CHANGED" | "PAGE_HIDDEN";

const headings = new Map<string, PageCode>([
  ["التسجيل بالكاميرا", "CAMERA_SCAN"],
  ["تعريف العنصر من الملصق", "SCAN_DRAFT"],
  ["هوية المؤسسة", "BUSINESS_IDENTITY"],
  ["مراجعة المالك لمسودات العناصر", "OWNER_REVIEW"],
  ["أجهزتك وجلساتك النشطة", "SESSION_SECURITY"],
  ["حالة التجهيز", "STATUS_REVIEW"],
]);

let active: { visitId: string; pageCode: PageCode; sequence: number; blocked: boolean } | null = null;
let queue = Promise.resolve();

function transmit(eventType: EventType, reasonCode: ReasonCode | null = null) {
  if (!active) return Promise.resolve();
  const payload = {
    visitId: active.visitId, pageCode: active.pageCode,
    sequence: ++active.sequence, eventType, reasonCode,
  };
  queue = queue.then(async () => {
    const response = await fetch("/api/onboarding/journey-events", {
      method: "POST", credentials: "same-origin", keepalive: true,
      headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
    });
    if (!response.ok && response.status !== 401) throw new Error("JOURNEY_EVENT_REJECTED");
  }).catch(() => undefined);
  return queue;
}

function start(pageCode: PageCode) {
  active = { visitId: crypto.randomUUID(), pageCode, sequence: 0, blocked: false };
  return transmit("STARTED");
}

async function select(pageCode: PageCode) {
  if (active?.pageCode === pageCode) {
    if (active.blocked) { active.blocked = false; await transmit("RESUMED"); }
    return;
  }
  if (active) await transmit("STOPPED", "SECTION_CHANGED");
  await start(pageCode);
}

function pageFor(target: EventTarget | null): PageCode | null {
  const section = target instanceof Element ? target.closest("section") : null;
  const heading = section?.querySelector("h2")?.textContent?.trim();
  return heading ? headings.get(heading) ?? null : null;
}

document.addEventListener("focusin", event => { const page = pageFor(event.target); if (page) void select(page); });
document.addEventListener("click", event => { const page = pageFor(event.target); if (page) void select(page); }, true);
document.addEventListener("visibilitychange", () => {
  if (document.hidden && active) { void transmit("STOPPED", "PAGE_HIDDEN"); active = null; }
});
window.addEventListener("pagehide", () => { if (active) { void transmit("STOPPED", "PAGE_HIDDEN"); active = null; } });

const observer = new MutationObserver(records => {
  for (const record of records) for (const node of record.addedNodes) {
    if (!(node instanceof Element)) continue;
    const text = node.textContent ?? "";
    const reason: ReasonCode | null = /لم يُمنح إذن الكاميرا/.test(text) ? "CAMERA_PERMISSION"
      : /تعذر تشغيل الكاميرا|تعذرت قراءة الصورة/.test(text) ? "CAMERA_UNAVAILABLE"
        : node.matches('[role="alert"]') || node.querySelector('[role="alert"]') ? "SERVER_READBACK_ERROR" : null;
    if (reason && active && !active.blocked) { active.blocked = true; void transmit("BLOCKED", reason); }
  }
});
observer.observe(document.documentElement, { childList: true, subtree: true });

const boot = new MutationObserver(() => {
  if (!document.querySelector("main.setup header .eyebrow")) return;
  boot.disconnect(); void start("ONBOARDING_HOME");
});
boot.observe(document.documentElement, { childList: true, subtree: true });
