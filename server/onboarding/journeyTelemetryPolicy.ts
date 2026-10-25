export const ONBOARDING_PAGE_CODES = [
  "ONBOARDING_HOME",
  "CAMERA_SCAN",
  "SCAN_DRAFT",
  "BUSINESS_IDENTITY",
  "OWNER_REVIEW",
  "SESSION_SECURITY",
  "STATUS_REVIEW",
] as const;

export const JOURNEY_EVENT_TYPES = [
  "STARTED",
  "HEARTBEAT",
  "BLOCKED",
  "RESUMED",
  "STOPPED",
  "COMPLETED",
] as const;

export const JOURNEY_REASON_CODES = [
  "CAMERA_PERMISSION",
  "CAMERA_UNAVAILABLE",
  "SERVER_READBACK_ERROR",
  "SESSION_EXPIRED",
  "REQUIRED_INPUT",
  "OWNER_REVIEW_PENDING",
  "SECTION_CHANGED",
  "PAGE_HIDDEN",
] as const;

export type OnboardingPageCode = typeof ONBOARDING_PAGE_CODES[number];
export type JourneyEventType = typeof JOURNEY_EVENT_TYPES[number];
export type JourneyReasonCode = typeof JOURNEY_REASON_CODES[number];

export type StoredJourneyEvent = {
  visitId: string;
  actorId: number;
  pageCode: OnboardingPageCode;
  sequence: number;
  eventType: JourneyEventType;
  reasonCode: JourneyReasonCode | null;
  createdAt: string;
};

export type JourneyEventCandidate = Omit<StoredJourneyEvent, "createdAt">;

export class JourneyTelemetryPolicyError extends Error {
  readonly code: string;
  constructor(code: string) { super(code); this.code = code; }
}

const transitions: Record<JourneyEventType, ReadonlySet<JourneyEventType>> = {
  STARTED: new Set(["HEARTBEAT", "BLOCKED", "STOPPED", "COMPLETED"]),
  HEARTBEAT: new Set(["HEARTBEAT", "BLOCKED", "STOPPED", "COMPLETED"]),
  BLOCKED: new Set(["RESUMED", "STOPPED", "COMPLETED"]),
  RESUMED: new Set(["HEARTBEAT", "BLOCKED", "STOPPED", "COMPLETED"]),
  STOPPED: new Set(),
  COMPLETED: new Set(),
};

function samePayload(left: StoredJourneyEvent, right: JourneyEventCandidate) {
  return left.visitId === right.visitId && left.actorId === right.actorId &&
    left.pageCode === right.pageCode && left.sequence === right.sequence &&
    left.eventType === right.eventType && left.reasonCode === right.reasonCode;
}

export function resolveJourneyEvent(
  stored: StoredJourneyEvent[],
  candidate: JourneyEventCandidate,
): { kind: "INSERT" } | { kind: "REPLAY"; event: StoredJourneyEvent } {
  if (!Number.isSafeInteger(candidate.sequence) || candidate.sequence < 1 || candidate.sequence > 1000) {
    throw new JourneyTelemetryPolicyError("INVALID_EVENT_SEQUENCE");
  }
  if (candidate.eventType === "BLOCKED" && !candidate.reasonCode) {
    throw new JourneyTelemetryPolicyError("BLOCK_REASON_REQUIRED");
  }
  if (candidate.reasonCode && candidate.eventType !== "BLOCKED" && candidate.eventType !== "STOPPED") {
    throw new JourneyTelemetryPolicyError("REASON_ONLY_ALLOWED_FOR_BLOCKED_OR_STOPPED_EVENT");
  }
  const ordered = [...stored].sort((a, b) => a.sequence - b.sequence);
  const replay = ordered.find(item => item.sequence === candidate.sequence);
  if (replay) {
    if (samePayload(replay, candidate)) return { kind: "REPLAY", event: replay };
    throw new JourneyTelemetryPolicyError("EVENT_SEQUENCE_CONFLICT");
  }
  if (!ordered.length) {
    if (candidate.sequence !== 1 || candidate.eventType !== "STARTED") {
      throw new JourneyTelemetryPolicyError("VISIT_MUST_START_EXPLICITLY");
    }
    return { kind: "INSERT" };
  }
  if (ordered.some(item => item.visitId !== candidate.visitId || item.actorId !== candidate.actorId || item.pageCode !== candidate.pageCode)) {
    throw new JourneyTelemetryPolicyError("VISIT_SCOPE_CONFLICT");
  }
  const last = ordered.at(-1)!;
  if (candidate.sequence !== last.sequence + 1) throw new JourneyTelemetryPolicyError("EVENT_SEQUENCE_GAP");
  if (!transitions[last.eventType].has(candidate.eventType)) throw new JourneyTelemetryPolicyError("INVALID_EVENT_TRANSITION");
  return { kind: "INSERT" };
}

export type JourneyVisitSummary = {
  visitId: string;
  pageCode: OnboardingPageCode;
  state: JourneyEventType;
  startedAt: string;
  lastEventAt: string;
  durationMs: number | null;
  blockedDurationMs: number | null;
  blockCount: number;
  resumeCount: number;
  reasonCodes: JourneyReasonCode[];
};

export function summarizeJourneyVisit(events: StoredJourneyEvent[]): JourneyVisitSummary {
  const ordered = [...events].sort((a, b) => a.sequence - b.sequence);
  const first = ordered[0], last = ordered.at(-1);
  if (!first || !last || first.eventType !== "STARTED") throw new JourneyTelemetryPolicyError("INVALID_STORED_VISIT");
  const terminal = last.eventType === "STOPPED" || last.eventType === "COMPLETED";
  let blockedAt: number | null = null, blockedDuration = 0, blockCount = 0, resumeCount = 0;
  const reasons = new Set<JourneyReasonCode>();
  for (const event of ordered) {
    const at = Date.parse(event.createdAt);
    if (!Number.isFinite(at)) throw new JourneyTelemetryPolicyError("INVALID_EVENT_TIMESTAMP");
    if (event.reasonCode) reasons.add(event.reasonCode);
    if (event.eventType === "BLOCKED") {
      blockedAt = at; blockCount++;
    } else if (event.eventType === "RESUMED") {
      resumeCount++;
      if (blockedAt !== null) { blockedDuration += Math.max(0, at - blockedAt); blockedAt = null; }
    } else if ((event.eventType === "STOPPED" || event.eventType === "COMPLETED") && blockedAt !== null) {
      blockedDuration += Math.max(0, at - blockedAt); blockedAt = null;
    }
  }
  const start = Date.parse(first.createdAt), end = Date.parse(last.createdAt);
  return {
    visitId: first.visitId,
    pageCode: first.pageCode,
    state: last.eventType,
    startedAt: first.createdAt,
    lastEventAt: last.createdAt,
    durationMs: terminal ? Math.max(0, end - start) : null,
    blockedDurationMs: blockCount === 0 ? null : blockedAt === null ? blockedDuration : null,
    blockCount,
    resumeCount,
    reasonCodes: [...reasons],
  };
}
