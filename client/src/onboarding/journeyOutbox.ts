export type JourneyPageCode = "ONBOARDING_HOME" | "CAMERA_SCAN" | "SCAN_DRAFT" |
  "BUSINESS_IDENTITY" | "OWNER_REVIEW" | "SESSION_SECURITY" | "STATUS_REVIEW";
export type JourneyEventType = "STARTED" | "BLOCKED" | "RESUMED" | "STOPPED" | "COMPLETED";
export type JourneyReasonCode = "CAMERA_PERMISSION" | "CAMERA_UNAVAILABLE" |
  "SERVER_READBACK_ERROR" | "SECTION_CHANGED" | "PAGE_HIDDEN";
export type JourneyPendingEvent = {
  visitId: string;
  pageCode: JourneyPageCode;
  sequence: number;
  eventType: JourneyEventType;
  reasonCode: JourneyReasonCode | null;
};

export const JOURNEY_OUTBOX_STORAGE_KEY = "hrb_onboarding_journey_outbox_v1";
export const JOURNEY_OUTBOX_LIMIT = 100;

const pageCodes = new Set<JourneyPageCode>([
  "ONBOARDING_HOME", "CAMERA_SCAN", "SCAN_DRAFT", "BUSINESS_IDENTITY",
  "OWNER_REVIEW", "SESSION_SECURITY", "STATUS_REVIEW",
]);
const eventTypes = new Set<JourneyEventType>(["STARTED", "BLOCKED", "RESUMED", "STOPPED", "COMPLETED"]);
const reasonCodes = new Set<JourneyReasonCode>([
  "CAMERA_PERMISSION", "CAMERA_UNAVAILABLE", "SERVER_READBACK_ERROR",
  "SECTION_CHANGED", "PAGE_HIDDEN",
]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const eventKeys = ["eventType", "pageCode", "reasonCode", "sequence", "visitId"];

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isExactKeys(value: Record<string, unknown>, keys: string[]) {
  const actual = Object.keys(value).sort();
  return actual.length === keys.length && actual.every((key, index) => key === keys[index]);
}

function parseEvent(value: unknown): JourneyPendingEvent | null {
  if (!isPlainRecord(value) || !isExactKeys(value, eventKeys)) return null;
  const { visitId, pageCode, sequence, eventType, reasonCode } = value;
  if (typeof visitId !== "string" || !uuid.test(visitId)) return null;
  if (typeof pageCode !== "string" || !pageCodes.has(pageCode as JourneyPageCode)) return null;
  if (!Number.isInteger(sequence) || (sequence as number) < 2 || (sequence as number) > 1000) return null;
  if (typeof eventType !== "string" || eventType === "STARTED" || !eventTypes.has(eventType as JourneyEventType)) return null;
  if (reasonCode !== null && (typeof reasonCode !== "string" || !reasonCodes.has(reasonCode as JourneyReasonCode))) return null;
  if (eventType === "BLOCKED" && reasonCode === null) return null;
  if ((eventType === "RESUMED" || eventType === "COMPLETED") && reasonCode !== null) return null;
  return value as JourneyPendingEvent;
}

function validateEvents(values: unknown[]): JourneyPendingEvent[] | null {
  if (values.length > JOURNEY_OUTBOX_LIMIT) return null;
  const lastByVisit = new Map<string, { pageCode: JourneyPageCode; sequence: number }>();
  const events: JourneyPendingEvent[] = [];
  for (const value of values) {
    const event = parseEvent(value);
    if (!event) return null;
    const previous = lastByVisit.get(event.visitId);
    if (previous && (previous.pageCode !== event.pageCode || previous.sequence >= event.sequence)) return null;
    lastByVisit.set(event.visitId, { pageCode: event.pageCode, sequence: event.sequence });
    events.push(event);
  }
  return events;
}

export function restoreJourneyOutbox(serialized: string | null): JourneyPendingEvent[] {
  if (!serialized) return [];
  try {
    const parsed: unknown = JSON.parse(serialized);
    if (!isPlainRecord(parsed) || !isExactKeys(parsed, ["events", "version"]) || parsed.version !== 1 || !Array.isArray(parsed.events)) return [];
    return validateEvents(parsed.events) ?? [];
  } catch {
    return [];
  }
}

export function serializeJourneyOutbox(events: JourneyPendingEvent[]): string {
  const validated = validateEvents(events);
  if (!validated || validated.length !== events.length) throw new Error("INVALID_JOURNEY_OUTBOX");
  return JSON.stringify({ version: 1, events: validated });
}
