/**
 * Google Maps integration for HRB — sovereign key, no third-party proxy.
 *
 * This file previously routed every Maps call through a development-platform
 * proxy using that platform's credentials:
 *
 *   baseUrl / apiKey were read from the development platform's own environment
 *   variables and every call was rewritten to `<proxy>/v1/maps/proxy<endpoint>`.
 *
 * Every shipment coordinate, driver position and trip route therefore travelled
 * through an intermediary HRB does not control, on a key HRB does not own. Four
 * reasons that is unacceptable for this platform specifically:
 *
 *  - PDPL localisation: a driver's GPS position is personal data. Routing it
 *    through a foreign intermediary places it outside the controller's custody
 *    and outside what can be attested to SDAIA.
 *  - Processing record: SDAIA supervision requires naming every processor and
 *    transfer path. An undocumented proxy cannot be named.
 *  - Insurance evidence: coordinates that passed through an unaccountable
 *    intermediary are weaker evidence in a cargo claim than coordinates fetched
 *    directly under the carrier's own key.
 *  - Operational independence: the platform depended on a credential it did not
 *    hold and could not renew.
 *
 * `server/privacy-gates.test.ts` asserts exactly this: the server map module must
 * read GOOGLE_MAPS_SERVER_API_KEY and must carry no reference to the built-in
 * platform credentials. The gate was written deliberately; the code had drifted
 * away from it, and the drift came from the development environment rather than
 * from any business requirement.
 *
 * Key separation is intentional and not redundant:
 *   GOOGLE_MAPS_SERVER_API_KEY   — server only, never sent to a browser, used
 *                                  for geocoding, directions and distance work.
 *   VITE_GOOGLE_MAPS_BROWSER_KEY — necessarily public, and therefore restricted
 *                                  by HTTP referrer rather than kept secret.
 * A browser key cannot be hidden, so it is constrained instead; a server key can
 * be kept, so it is never exposed. Using one key for both would mean either
 * publishing a privileged credential or breaking the map in the browser.
 *
 * Main function: makeRequest<T>(endpoint, params).
 */


// ============================================================================
// Configuration
// ============================================================================

type MapsConfig = {
  baseUrl: string;
  apiKey: string;
};

const GOOGLE_MAPS_BASE_URL = "https://maps.googleapis.com";

function getMapsConfig(): MapsConfig {
  // Keep sourceAgent and /ready's server gate effective even when an operator
  // has provisioned the credential ahead of activating the service.
  if (process.env.HRB_GOOGLE_MAPS_SERVER_ENABLED !== "true") {
    throw new Error("MAPS_SERVER_DISABLED");
  }
  const apiKey = (process.env.GOOGLE_MAPS_SERVER_API_KEY ?? "").trim();

  if (!apiKey) {
    // Fails loudly rather than falling back to a proxy or returning empty
    // results. A map that silently shows nothing is indistinguishable from a
    // route that genuinely has no path, and the owner asked for no fabricated
    // data — a silent empty result is fabricated data with extra steps.
    throw new Error(
      "GOOGLE_MAPS_SERVER_API_KEY is not configured. HRB requires its own Google " +
        "Maps server key; requests are never routed through a third-party proxy.",
    );
  }

  if (apiKey === process.env.VITE_GOOGLE_MAPS_BROWSER_KEY?.trim()) {
    throw new Error("MAPS_SERVER_KEY_MUST_BE_SEPARATE");
  }
  return { baseUrl: GOOGLE_MAPS_BASE_URL, apiKey };
}

// ============================================================================
// Core Request Handler
// ============================================================================

interface RequestOptions {
  method?: "GET" | "POST";
  body?: Record<string, unknown>;
}

/**
 * Make authenticated requests to Google Maps APIs
 * 
 * @param endpoint - The API endpoint (e.g., "/maps/api/geocode/json")
 * @param params - Query parameters for the request
 * @param options - Additional request options
 * @returns The API response
 */
export async function makeRequest<T = unknown>(
  endpoint: string,
  params: Record<string, unknown> = {},
  options: RequestOptions = {}
): Promise<T> {
  const { baseUrl, apiKey } = getMapsConfig();

  // Direct to Google, under HRB's own key. The previous form inserted
  // `/v1/maps/proxy` — an intermediary hop that is now gone.
  const url = new URL(endpoint, baseUrl);
  if (url.origin !== baseUrl || url.username || url.password) {
    throw new Error("MAPS_INVALID_ENDPOINT");
  }

  // Add other query parameters
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      url.searchParams.append(key, String(value));
    }
  });
  url.searchParams.set("key", apiKey);

  const response = await fetch(url.toString(), {
    method: options.method || "GET",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`Google Maps API request failed (${response.status})`);
  }

  const payload: unknown = await response.json();
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    const apiStatus = typeof record.status === "string" ? record.status : null;
    // Google Maps Web Services commonly report authorization, quota and input
    // failures inside a JSON body while still returning HTTP 200. Treating that
    // transport-level success as an integration success would make readiness
    // probes and callers lie. ZERO_RESULTS is a valid empty result, not a fault.
    if (apiStatus && apiStatus !== "OK" && apiStatus !== "ZERO_RESULTS") {
      // Provider messages may echo the full URL, credential or coordinates.
      const status = /^[A-Z_]{1,60}$/.test(apiStatus) ? apiStatus : "UNKNOWN_ERROR";
      throw new Error(`Google Maps API returned ${status}`);
    }
  }

  return payload as T;
}

// ============================================================================
// Type Definitions
// ============================================================================

export type TravelMode = "driving" | "walking" | "bicycling" | "transit";
export type MapType = "roadmap" | "satellite" | "terrain" | "hybrid";
export type SpeedUnit = "KPH" | "MPH";

export type LatLng = {
  lat: number;
  lng: number;
};

export type DirectionsResult = {
  routes: Array<{
    legs: Array<{
      distance: { text: string; value: number };
      duration: { text: string; value: number };
      start_address: string;
      end_address: string;
      start_location: LatLng;
      end_location: LatLng;
      steps: Array<{
        distance: { text: string; value: number };
        duration: { text: string; value: number };
        html_instructions: string;
        travel_mode: string;
        start_location: LatLng;
        end_location: LatLng;
      }>;
    }>;
    overview_polyline: { points: string };
    summary: string;
    warnings: string[];
    waypoint_order: number[];
  }>;
  status: string;
};

export type DistanceMatrixResult = {
  rows: Array<{
    elements: Array<{
      distance: { text: string; value: number };
      duration: { text: string; value: number };
      status: string;
    }>;
  }>;
  origin_addresses: string[];
  destination_addresses: string[];
  status: string;
};

export type GeocodingResult = {
  results: Array<{
    address_components: Array<{
      long_name: string;
      short_name: string;
      types: string[];
    }>;
    formatted_address: string;
    geometry: {
      location: LatLng;
      location_type: string;
      viewport: {
        northeast: LatLng;
        southwest: LatLng;
      };
    };
    place_id: string;
    types: string[];
  }>;
  status: string;
};

export type PlacesSearchResult = {
  results: Array<{
    place_id: string;
    name: string;
    formatted_address: string;
    geometry: {
      location: LatLng;
    };
    rating?: number;
    user_ratings_total?: number;
    business_status?: string;
    types: string[];
  }>;
  status: string;
};

export type PlaceDetailsResult = {
  result: {
    place_id: string;
    name: string;
    formatted_address: string;
    formatted_phone_number?: string;
    international_phone_number?: string;
    website?: string;
    rating?: number;
    user_ratings_total?: number;
    reviews?: Array<{
      author_name: string;
      rating: number;
      text: string;
      time: number;
    }>;
    opening_hours?: {
      open_now: boolean;
      weekday_text: string[];
    };
    geometry: {
      location: LatLng;
    };
  };
  status: string;
};

export type ElevationResult = {
  results: Array<{
    elevation: number;
    location: LatLng;
    resolution: number;
  }>;
  status: string;
};

export type TimeZoneResult = {
  dstOffset: number;
  rawOffset: number;
  status: string;
  timeZoneId: string;
  timeZoneName: string;
};

export type RoadsResult = {
  snappedPoints: Array<{
    location: LatLng;
    originalIndex?: number;
    placeId: string;
  }>;
};

// ============================================================================
// Google Maps API Reference
// ============================================================================

/**
 * GEOCODING - Convert between addresses and coordinates
 * Endpoint: /maps/api/geocode/json
 * Input: { address: string } OR { latlng: string }  // latlng: "37.42,-122.08"
 * Output: GeocodingResult  // results[0].geometry.location, results[0].formatted_address
 */

/**
 * DIRECTIONS - Get navigation routes between locations
 * Endpoint: /maps/api/directions/json
 * Input: { origin: string, destination: string, mode?: TravelMode, waypoints?: string, alternatives?: boolean }
 * Output: DirectionsResult  // routes[0].legs[0].distance, duration, steps
 */

/**
 * DISTANCE MATRIX - Calculate travel times/distances for multiple origin-destination pairs
 * Endpoint: /maps/api/distancematrix/json
 * Input: { origins: string, destinations: string, mode?: TravelMode, units?: "metric"|"imperial" }  // origins: "NYC|Boston"
 * Output: DistanceMatrixResult  // rows[0].elements[1] = first origin to second destination
 */

/**
 * PLACE SEARCH - Find businesses/POIs by text query
 * Endpoint: /maps/api/place/textsearch/json
 * Input: { query: string, location?: string, radius?: number, type?: string }  // location: "40.7,-74.0"
 * Output: PlacesSearchResult  // results[].name, rating, geometry.location, place_id
 */

/**
 * NEARBY SEARCH - Find places near a specific location
 * Endpoint: /maps/api/place/nearbysearch/json
 * Input: { location: string, radius: number, type?: string, keyword?: string }  // location: "40.7,-74.0"
 * Output: PlacesSearchResult
 */

/**
 * PLACE DETAILS - Get comprehensive information about a specific place
 * Endpoint: /maps/api/place/details/json
 * Input: { place_id: string, fields?: string }  // fields: "name,rating,opening_hours,website"
 * Output: PlaceDetailsResult  // result.name, rating, opening_hours, etc.
 */

/**
 * ELEVATION - Get altitude data for geographic points
 * Endpoint: /maps/api/elevation/json
 * Input: { locations?: string, path?: string, samples?: number }  // locations: "39.73,-104.98|36.45,-116.86"
 * Output: ElevationResult  // results[].elevation (meters)
 */

/**
 * TIME ZONE - Get timezone information for a location
 * Endpoint: /maps/api/timezone/json
 * Input: { location: string, timestamp: number }  // timestamp: Math.floor(Date.now()/1000)
 * Output: TimeZoneResult  // timeZoneId, timeZoneName
 */

/**
 * ROADS - Snap GPS traces to roads, find nearest roads, get speed limits
 * - /v1/snapToRoads: Input: { path: string, interpolate?: boolean }  // path: "lat,lng|lat,lng"
 * - /v1/nearestRoads: Input: { points: string }  // points: "lat,lng|lat,lng"
 * - /v1/speedLimits: Input: { path: string, units?: SpeedUnit }
 * Output: RoadsResult
 */

/**
 * PLACE AUTOCOMPLETE - Real-time place suggestions as user types
 * Endpoint: /maps/api/place/autocomplete/json
 * Input: { input: string, location?: string, radius?: number }
 * Output: { predictions: Array<{ description: string, place_id: string }> }
 */

/**
 * STATIC MAPS - Generate map images as URLs (for emails, reports, <img> tags)
 * Endpoint: /maps/api/staticmap
 * Input: URL params - center: string, zoom: number, size: string, markers?: string, maptype?: MapType
 * Output: Image URL (not JSON) - use directly in <img src={url} />
 * Note: Construct URL manually with getMapsConfig() for auth
 */




