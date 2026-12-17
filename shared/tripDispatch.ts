// Advisory dispatch only. The deployed trips table has no planned windows.
// Treat a still-open trip as occupying its resources until it is closed.
type Vehicle = {
  id: number; tenantId: string; status: string; assignedDriverId: number | null;
  maxPayloadKg: number | null; type: string;
};
type Driver = {
  id: number; tenantId: string; status: string; assignedVehicleId: number | null;
};
type Booking = {
  tenantId: string; status: string; driverId: number | null; vehicleId: number | null;
};

export type DispatchJob = {
  startMs: number;
  durationMin: number;
  distanceM: number;
  payloadKg: number;
  vehicleType: "truck" | "van" | "pickup" | "trailer";
};
type Rates = { perKmHalala: number; perHourHalala: number };

function whole(value: number, min: number, max: number) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError("Invalid dispatch input");
}

// Round the combined estimate once, to the nearest halala (ties up). All
// intermediate values are whole numbers below Number.MAX_SAFE_INTEGER.
export function costHalala(job: DispatchJob, rates: Rates) {
  whole(job.distanceM, 1, 10_000_000);
  whole(job.durationMin, 1, 60 * 24 * 30);
  whole(rates.perKmHalala, 0, 1_000_000);
  whole(rates.perHourHalala, 0, 1_000_000);
  const numerator = job.distanceM * rates.perKmHalala * 3 + job.durationMin * rates.perHourHalala * 50;
  return Math.floor((numerator + 1500) / 3000);
}

export function pairReady(
  vehicle: Pick<Vehicle, "id" | "assignedDriverId" | "status">,
  driver: Pick<Driver, "id" | "assignedVehicleId" | "status">,
) {
  return vehicle.status === "active" && driver.status === "available"
    && (vehicle.assignedDriverId == null || vehicle.assignedDriverId === driver.id)
    && (driver.assignedVehicleId == null || driver.assignedVehicleId === vehicle.id);
}

export function previewDispatch(
  tenantId: string,
  fleet: readonly Vehicle[],
  staff: readonly Driver[],
  existing: readonly Booking[],
  jobs: readonly DispatchJob[],
  rates: Rates,
  nowMs: number,
) {
  whole(jobs.length, 1, 30);
  whole(nowMs, 1, Number.MAX_SAFE_INTEGER);
  if (!tenantId.trim()) throw new RangeError("Tenant required");
  const vehiclesBusy = new Map<number, number>();
  const driversBusy = new Map<number, number>();
  for (const row of existing) {
    if (row.tenantId !== tenantId || row.status === "completed" || row.status === "cancelled") continue;
    if (row.vehicleId != null) vehiclesBusy.set(row.vehicleId, Infinity);
    if (row.driverId != null) driversBusy.set(row.driverId, Infinity);
  }
  // Earliest start first. For simultaneous jobs, consider heavier cargo first.
  // Prefer the smallest adequate vehicle, followed by an existing driver link.
  const available = fleet.filter(v => v.tenantId === tenantId && v.status === "active"
      && v.maxPayloadKg != null && Number.isSafeInteger(v.maxPayloadKg) && v.maxPayloadKg > 0)
    .sort((a, b) => a.maxPayloadKg! - b.maxPayloadKg! || a.id - b.id);
  const drivers = staff.filter(d => d.tenantId === tenantId && d.status === "available")
    .sort((a, b) => Number(a.assignedVehicleId === null) - Number(b.assignedVehicleId === null) || a.id - b.id);
  const ordered = jobs.map((job, index) => {
    whole(job.startMs, nowMs, nowMs + 366 * 24 * 3600_000);
    whole(job.payloadKg, 1, 1_000_000);
    return { job, index, estimatedHalala: costHalala(job, rates) };
  }).sort((a, b) => a.job.startMs - b.job.startMs || b.job.payloadKg - a.job.payloadKg || a.index - b.index);
  return ordered.map(({ job, index, estimatedHalala }) => {
    const endMs = job.startMs + job.durationMin * 60_000;
    const result = { index, startMs: job.startMs, endMs, estimatedHalala };
    for (const vehicle of available) {
      if (vehicle.type !== job.vehicleType || vehicle.maxPayloadKg! < job.payloadKg
        || (vehiclesBusy.get(vehicle.id) ?? 0) > job.startMs) continue;
      const driver = drivers.find(d => (driversBusy.get(d.id) ?? 0) <= job.startMs && pairReady(vehicle, d));
      if (!driver) continue;
      vehiclesBusy.set(vehicle.id, endMs);
      driversBusy.set(driver.id, endMs);
      return { ...result, vehicleId: vehicle.id, driverId: driver.id };
    }
    return { ...result, vehicleId: null, driverId: null };
  });
}
