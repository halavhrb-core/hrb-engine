export type Freshness = "LIVE" | "STALE" | "UNKNOWN";
export type Sample = { id: string; time: string; value: number };
export type SensorPolicy = {
  liveSeconds: number; unknownSeconds: number; maxGapSeconds: number;
  breachSeconds: number; upperLimit: number | null; lowerLimit: number | null;
};

export function assertPolicy(p: SensorPolicy): void {
  for (const v of [p.liveSeconds, p.unknownSeconds, p.maxGapSeconds, p.breachSeconds]) {
    if (!Number.isSafeInteger(v) || v <= 0) throw new Error("INVALID_SENSOR_POLICY");
  }
  if (p.liveSeconds > p.unknownSeconds || p.maxGapSeconds > p.liveSeconds ||
      p.breachSeconds > 86400 || p.unknownSeconds > 604800 ||
      [p.upperLimit, p.lowerLimit].some(v => v !== null && !Number.isFinite(v)) ||
      (p.upperLimit !== null && p.lowerLimit !== null && p.lowerLimit >= p.upperLimit)) {
    throw new Error("INVALID_SENSOR_POLICY");
  }
}

export function freshness(time: string | null, p: SensorPolicy, now: Date): Freshness {
  assertPolicy(p);
  const stamp = time === null ? NaN : Date.parse(time);
  const age = now.getTime() - stamp;
  // Future events never become live by virtue of a negative age.
  if (!Number.isFinite(age) || age < 0 || age > p.unknownSeconds * 1000) return "UNKNOWN";
  return age <= p.liveSeconds * 1000 ? "LIVE" : "STALE";
}

export function continuousBreach(samples: readonly Sample[], p: SensorPolicy, now: Date) {
  assertPolicy(p);
  const start = now.getTime() - p.breachSeconds * 1000;
  const gap = p.maxGapSeconds * 1000;
  const rows = [...samples].filter(r => Number.isFinite(r.value) && Number.isFinite(Date.parse(r.time)))
    .sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  // Include the immediate sample before the window to prove coverage at its start.
  const before = rows.filter(r => Date.parse(r.time) <= start).at(-1);
  const inWindow = rows.filter(r => Date.parse(r.time) > start && Date.parse(r.time) <= now.getTime());
  const covered = before ? [before, ...inWindow] : inWindow;
  if (!before || start - Date.parse(before.time) > gap || covered.length < 3 ||
      freshness(covered.at(-1)?.time ?? null, p, now) !== "LIVE" ||
      now.getTime() - Date.parse(covered.at(-1)!.time) > gap) return null;
  for (let i = 1; i < covered.length; i++) {
    if (Date.parse(covered[i].time) - Date.parse(covered[i - 1].time) > gap) return null;
  }
  const high = p.upperLimit !== null && covered.every(r => r.value > p.upperLimit!);
  const low = p.lowerLimit !== null && covered.every(r => r.value < p.lowerLimit!);
  if (!high && !low) return null;
  return { direction: high ? "HIGH" as const : "LOW" as const,
    evidenceIds: covered.map(r => r.id), from: new Date(start).toISOString(),
    to: now.toISOString(), durationSeconds: p.breachSeconds };
}

export function dueExpiryThreshold(daysLeft: number, sent: readonly number[]): number | null {
  if (!Number.isSafeInteger(daysLeft) || daysLeft < 0) return null;
  const crossed = [90, 60, 30, 7, 1].filter(v => daysLeft <= v);
  const urgent = crossed.at(-1);
  // On recovery send the most urgent crossed threshold, not a flood of old alerts.
  return urgent !== undefined && !sent.includes(urgent) ? urgent : null;
}

export type EvidenceReference = { id: string; tenantId: string; entityRef: string;
  validUntil: string; revoked: boolean; supportsClaim: boolean };
export function evidenceBackedAnswer(tenantId: string, entityRef: string, claim: string,
  ids: readonly string[], resolved: readonly EvidenceReference[], now: Date) {
  const unique = [...new Set(ids)];
  const valid = unique.length > 0 && unique.every(id => resolved.some(r =>
    r.id === id && r.tenantId === tenantId && r.entityRef === entityRef &&
    !r.revoked && r.supportsClaim && Date.parse(r.validUntil) > now.getTime()));
  return valid ? { status: "SUPPORTED" as const, answer: claim, evidence_ids: unique }
    : { status: "UNKNOWN" as const, answer: "لا أعلم؛ لا يوجد دليل صالح يدعم هذه الإجابة.", evidence_ids: [] };
}
