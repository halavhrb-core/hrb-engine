/**
 * GPS Tracking Integration Adapter
 * Connects to GPS hardware providers for real-time vehicle tracking.
 * DISABLED by default — requires GPS_PROVIDER_URL, GPS_API_KEY
 */

export interface GpsPosition {
  vehicleId: string;
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  timestamp: number;
}

export async function getVehiclePosition(vehicleId: string): Promise<GpsPosition | null> {
  const providerUrl = process.env.GPS_PROVIDER_URL;
  const apiKey = process.env.GPS_API_KEY;
  if (!providerUrl || !apiKey) return null;
  console.log('[GPS] Would fetch position for:', vehicleId);
  return null;
}

export async function getFleetPositions(tenantId: number): Promise<GpsPosition[]> {
  const providerUrl = process.env.GPS_PROVIDER_URL;
  if (!providerUrl) return [];
  console.log('[GPS] Would fetch fleet positions for tenant:', tenantId);
  return [];
}
