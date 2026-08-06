const GOOGLE_MAPS_ORIGIN = "https://maps.googleapis.com";
const ALLOWED_ENDPOINTS = new Set([
  "/maps/api/geocode/json",
  "/maps/api/directions/json",
  "/maps/api/distancematrix/json",
  "/maps/api/place/textsearch/json",
  "/maps/api/place/nearbysearch/json",
  "/maps/api/place/details/json",
  "/maps/api/place/autocomplete/json",
  "/maps/api/timezone/json",
]);

interface RequestOptions {
  method?: "GET";
}

export type TravelMode = "driving" | "walking" | "bicycling" | "transit";
export type LatLng = { lat: number; lng: number };

/**
 * HRB server-side Google Maps adapter.
 * It is fail-closed, endpoint-whitelisted, and uses a separate server key.
 * It must never be exposed as an arbitrary client proxy.
 */
export async function makeRequest<T = unknown>(
  endpoint: string,
  params: Record<string, unknown> = {},
  options: RequestOptions = {},
): Promise<T> {
  if (process.env.HRB_GOOGLE_MAPS_SERVER_ENABLED !== "true") {
    throw new Error("GOOGLE_MAPS_SERVER_GATE_CLOSED");
  }
  if (!ALLOWED_ENDPOINTS.has(endpoint)) throw new Error("GOOGLE_MAPS_ENDPOINT_NOT_ALLOWED");

  const apiKey = process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim();
  if (!apiKey) throw new Error("GOOGLE_MAPS_SERVER_KEY_NOT_CONFIGURED");

  const url = new URL(endpoint, GOOGLE_MAPS_ORIGIN);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("language", "ar");
  url.searchParams.set("region", "sa");

  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const serialized = String(value);
    if (serialized.length > 2000) throw new Error("GOOGLE_MAPS_PARAMETER_TOO_LONG");
    url.searchParams.set(key, serialized);
  }

  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`GOOGLE_MAPS_HTTP_${response.status}`);
  return response.json() as Promise<T>;
}
