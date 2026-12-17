// One configurable policy for both sides. This threshold describes recency,
// not a guarantee of physical location, device identity or delivery.
export const GPS_FRESH_MS = 60_000;

type Trip = {
  id: number;
  vehicleId: number | null;
  status: string;
  startedAt: Date | null;
};

type Point = {
  id: number;
  tenantId: string;
  tripId: number;
  vehicleId: number | null;
  source: string;
  recordedAt: Date;
  latitude: string;
  longitude: string;
};

function inRange(value: string, max: number) {
  return typeof value === "string" && value.trim() !== "" && Math.abs(Number(value)) <= max;
}

// An older client may submit a position without its observation time. Keep it
// in history, but the arrival time alone cannot establish a live observation.
export function captureTime(recordedAt: Date | undefined, receipt: Date) {
  if (recordedAt === undefined) return { source: "manual" as const, recordedAt: receipt };
  const ms = recordedAt.getTime();
  if (!Number.isFinite(ms) || ms > receipt.getTime()) return null;
  return { source: "device" as const, recordedAt };
}

// The incoming array is already scoped in SQL. Also filter at the boundary so
// accidental mixing of two tenants/trips cannot put another trail in history.
export function markRecent<T extends Point>(rows: readonly T[], tenantId: string, trip: Trip, nowMs: number) {
  const points = rows.filter(p => p.tenantId === tenantId && p.tripId === trip.id);
  const active = trip.status === "active" || trip.status === "in_progress";
  let newest: T | undefined;
  if (active && trip.vehicleId != null) {
    const started = trip.startedAt?.getTime() ?? -Infinity;
    for (const p of points) {
      if (p.vehicleId !== trip.vehicleId || (p.source !== "device" && p.source !== "gateway")) continue;
      if (!inRange(p.latitude, 90) || !inRange(p.longitude, 180)) continue;
      const t = p.recordedAt.getTime();
      if (!(t >= started && t <= nowMs && nowMs - t < GPS_FRESH_MS)) continue;
      if (!newest || t > newest.recordedAt.getTime() || (t === newest.recordedAt.getTime() && p.id > newest.id)) {
        newest = p;
      }
    }
  }
  return points.map(p => ({
    ...p,
    liveUntilMs: p === newest ? p.recordedAt.getTime() + GPS_FRESH_MS : null,
  }));
}

// No local reclassification of historical data. A stale, paused or failed
// query may never promote cached coordinates back to a live position.
export function splitTracking<T extends { tripId: number; liveUntilMs?: number | null }>(
  points: readonly T[], tripId: number, nowMs: number, updatedAt: number, online: boolean,
) {
  const scoped = points.filter(p => p.tripId === tripId);
  const current = online && updatedAt > 0 && updatedAt <= nowMs && nowMs - updatedAt < GPS_FRESH_MS;
  const recent = current ? scoped.find(p => p.liveUntilMs != null
    && p.liveUntilMs > nowMs && p.liveUntilMs - nowMs <= GPS_FRESH_MS) : undefined;
  return { recent, history: scoped.filter(p => p !== recent).reverse() };
}
