import { getOperationalReadiness, type OperationalReadiness } from "./operationalReadiness";

/**
 * Contract for a verified position. HRB intentionally does not fabricate a
 * position if a provider is merely configured: values may enter the platform
 * only through a provider-specific, verified adapter.
 */
export interface GpsPosition {
  vehicleId: string;
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  timestamp: number;
}

export function getGpsReadiness(): OperationalReadiness {
  return getOperationalReadiness("gps");
}

/**
 * The generic adapter never makes an unaudited provider request. Returning
 * `null` here does not mean “no vehicle position”; callers must inspect
 * `getGpsReadiness()` and render the blocked/prepared state honestly.
 */
export async function getVehiclePosition(_vehicleId: string): Promise<GpsPosition | null> {
  return null;
}

/**
 * See getVehiclePosition. A real fleet feed requires an approved provider
 * adapter, tenant binding, and a signed health receipt before it is registered.
 */
export async function getFleetPositions(_tenantId: string): Promise<GpsPosition[]> {
  return [];
}
