/**
 * HRB · محرك المطابقة — الجغرافيا
 * هافرساين + مزوّد مسار قابل للاستبدال + مناطق السوق
 */

export interface Point {
  lat: number;
  lng: number;
}

export function createPoint(lat: number, lng: number): Point {
  if (lat < -90 || lat > 90) throw new Error(`خط عرض غير صالح: ${lat}`);
  if (lng < -180 || lng > 180) throw new Error(`خط طول غير صالح: ${lng}`);
  return { lat, lng };
}

const R_KM = 6371.0;

export function haversineKm(a: Point, b: Point): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      sinLng * sinLng;
  return 2 * R_KM * Math.asin(Math.sqrt(h));
}

export interface RouteProvider {
  distanceKm(from: Point, to: Point): number;
  durationHours(from: Point, to: Point): number;
  isEstimate: boolean;
}

/**
 * مزوّد هافرساين — تقدير بمعامل تعرّج.
 * يُستبدل بـ OSRM أو Google Maps في الإنتاج.
 */
export class HaversineRouteProvider implements RouteProvider {
  readonly isEstimate = true;

  distanceKm(from: Point, to: Point): number {
    const straight = haversineKm(from, to);
    if (straight === 0) return 0;
    // معامل التعرّج: حضري 1.55، طريق سريع 1.25
    const factor = straight < 30 ? 1.55 : 1.25;
    return straight * factor;
  }

  durationHours(from: Point, to: Point): number {
    const km = this.distanceKm(from, to);
    // متوسط 60 كم/ساعة للشاحنات
    return km / 60;
  }
}

export interface MarketZone {
  zoneCode: string;
  labelAr: string;
  center: Point;
  radiusKm: number;
  zoneType: string;
  region: string;
}

export function createMarketZone(
  zoneCode: string,
  labelAr: string,
  center: Point,
  radiusKm: number,
  zoneType: string,
  region: string
): MarketZone {
  return { zoneCode, labelAr, center, radiusKm, zoneType, region };
}

export function zoneOf(zones: MarketZone[], p: Point): MarketZone | null {
  for (const z of zones) {
    if (haversineKm(z.center, p) <= z.radiusKm) return z;
  }
  return null;
}

export function nearestZone(
  zones: MarketZone[],
  p: Point
): { zone: MarketZone; distanceKm: number } | null {
  if (zones.length === 0) return null;
  let best = zones[0];
  let bestDist = haversineKm(best.center, p);
  for (const z of zones.slice(1)) {
    const d = haversineKm(z.center, p);
    if (d < bestDist) { best = z; bestDist = d; }
  }
  return { zone: best, distanceKm: bestDist };
}
