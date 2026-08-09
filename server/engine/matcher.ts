/**
 * HRB · محرك المطابقة — الواجهة الرئيسية
 * أربع طبقات ترشيح متتالية + ترتيب مركّب + إجراءات الضغطة الواحدة
 */

import { type Point, type RouteProvider, HaversineRouteProvider, type MarketZone, zoneOf } from "./geo.js";
import { type MarketSignal, type PriceBreakdown, type PriceInputs, TARIFF_TABLE, quote, q } from "./pricing.js";
import { type ReputationProfile, normalizedScore, badgeAr } from "./reputation.js";
import { Visibility, Availability, Relation, canSee } from "./visibility.js";
import { asLines } from "./pricing.js";

export { Visibility, Availability, Relation };
export type { Point, MarketZone, MarketSignal, ReputationProfile };

// ── مدخلات الطلب ──────────────────────────────────────────
export interface ShipmentRequest {
  requestId: string;
  tenantId: string;
  origin: Point;
  destination: Point;
  requiredCapabilities: Set<string>;
  weightTon: number;
  volumeM3?: number;
  tempRequiredC?: number;
  immediateDispatch: boolean;
  maxSearchRadiusKm: number;
  reeferHours: number;
  expectedWaitingHours: number;
  overnightNights: number;
}

export function createShipmentRequest(
  partial: Partial<ShipmentRequest> & Pick<ShipmentRequest, "requestId" | "tenantId" | "origin" | "destination" | "requiredCapabilities" | "weightTon">
): ShipmentRequest {
  return {
    immediateDispatch: true,
    maxSearchRadiusKm: 150,
    reeferHours: 0,
    expectedWaitingHours: 0,
    overnightNights: 0,
    ...partial,
  };
}

export interface AssetRecord {
  assetId: string;
  ownerTenantId: string;
  plateNo: string;
  chassisCode: string;
  bodyCode: string;
  capabilities: Set<string>;
  payloadTon: number;
  volumeM3?: number;
  tempMinC?: number;
  tempMaxC?: number;
  currentPosition: Point;
  visibility: Visibility;
  availability: Availability;
  freeAtHours: number;
}

// ── المخرجات ──────────────────────────────────────────────
export enum ExclusionStage {
  CAPABILITY = "capability",
  VISIBILITY = "visibility",
  GEOGRAPHY = "geography",
  CAPACITY = "capacity",
  TARIFF = "tariff",
}

export interface Exclusion {
  assetId: string;
  plateNo: string;
  stage: ExclusionStage;
  reasonAr: string;
}

export interface MatchAction {
  code: string;
  labelAr: string;
  primary: boolean;
  enabled: boolean;
  payload?: Record<string, unknown>;
}

export interface MatchResult {
  assetId: string;
  plateNo: string;
  ownerTenantId: string;
  bodyCode: string;
  distanceToPickupKm: number;
  etaToPickupHours: number;
  tripDistanceKm: number;
  price: PriceBreakdown;
  reputation: ReputationProfile;
  advanceBookingOnly: boolean;
  freeAtHours: number;
  proximityScore: number;
  reputationScore: number;
  priceScore: number;
  readinessScore: number;
  totalScore: number;
  actions: MatchAction[];
}

export interface MatchResponse {
  requestId: string;
  matches: MatchResult[];
  exclusions: Exclusion[];
  marketSignal: MarketSignal;
  isPriceEstimate: boolean;
  searchedCount: number;
}

// ── أوزان الترتيب ─────────────────────────────────────────
const RANK_WEIGHTS = {
  proximity: 0.35,
  reputation: 0.30,
  price: 0.20,
  readiness: 0.15,
};

export class MatchingEngine {
  private router: RouteProvider;
  private zones: MarketZone[];

  constructor(router?: RouteProvider, zones?: MarketZone[]) {
    this.router = router ?? new HaversineRouteProvider();
    this.zones = zones ?? [];
  }

  // ── الطبقة 1: القدرة ────────────────────────────────
  private passCapability(req: ShipmentRequest, a: AssetRecord): string | null {
    const missing: string[] = [];
    for (const cap of Array.from(req.requiredCapabilities)) {
      if (!a.capabilities.has(cap)) missing.push(cap);
    }
    if (missing.length > 0) return `قدرات ناقصة: ${missing.sort().join("، ")}`;
    return null;
  }

  // ── الطبقة 2: الرؤية ────────────────────────────────
  private passVisibility(
    req: ShipmentRequest,
    a: AssetRecord,
    relation: Relation
  ): { reason: string | null; advanceOnly: boolean } {
    const d = canSee(a.visibility, a.availability, relation, req.immediateDispatch);
    if (!d.allowed) {
      const mapping: Record<string, string> = {
        "availability:maintenance": "في الصيانة",
        "availability:out": "موقوف عن الخدمة",
        "busy_for_immediate:busy": "مشغول — الطلب فوري",
        "busy_for_immediate:reserved": "محجوز — الطلب فوري",
      };
      return {
        reason: mapping[d.reason] ?? "غير مرئي لهذا الطالب",
        advanceOnly: false,
      };
    }
    return { reason: null, advanceOnly: d.advanceBookingOnly };
  }

  // ── الطبقة 3: الجغرافيا ─────────────────────────────
  private passGeography(
    req: ShipmentRequest,
    a: AssetRecord
  ): { reason: string | null; km: number; hrs: number } {
    const km = q(this.router.distanceKm(a.currentPosition, req.origin));
    if (km > req.maxSearchRadiusKm) {
      return { reason: `يبعد ${km} كم — خارج نطاق البحث`, km, hrs: 0 };
    }
    const hrs = q(this.router.durationHours(a.currentPosition, req.origin));
    return { reason: null, km, hrs };
  }

  // ── الطبقة 4: السعة ─────────────────────────────────
  private passCapacity(req: ShipmentRequest, a: AssetRecord): string | null {
    if (req.weightTon > a.payloadTon) {
      return `الحمولة ${req.weightTon} ط تتجاوز ${a.payloadTon} ط`;
    }
    if (req.volumeM3 && a.volumeM3 && req.volumeM3 > a.volumeM3) {
      return `الحجم ${req.volumeM3} م³ يتجاوز ${a.volumeM3} م³`;
    }
    if (req.tempRequiredC !== undefined) {
      if (a.tempMinC === undefined || a.tempMaxC === undefined) {
        return "لا يدعم التحكم بالحرارة";
      }
      if (req.tempRequiredC < a.tempMinC || req.tempRequiredC > a.tempMaxC) {
        return `الحرارة ${req.tempRequiredC}° خارج المدى ${a.tempMinC}° إلى ${a.tempMaxC}°`;
      }
    }
    return null;
  }

  // ── الترتيب ─────────────────────────────────────────
  private score(results: MatchResult[]): void {
    if (results.length === 0) return;
    const maxDist = Math.max(...results.map((r) => r.distanceToPickupKm)) || 1;
    const prices = results.map((r) => r.price.total);
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const priceSpan = (maxPrice - minPrice) || 1;
    const maxWait = Math.max(...results.map((r) => r.freeAtHours)) || 1;

    for (const r of results) {
      r.proximityScore = q(1 - r.distanceToPickupKm / maxDist);
      r.reputationScore = normalizedScore(r.reputation);
      r.priceScore = q(1 - (r.price.total - minPrice) / priceSpan);
      r.readinessScore = q(1 - r.freeAtHours / maxWait);
      r.totalScore = q(
        r.proximityScore * RANK_WEIGHTS.proximity +
        r.reputationScore * RANK_WEIGHTS.reputation +
        r.priceScore * RANK_WEIGHTS.price +
        r.readinessScore * RANK_WEIGHTS.readiness
      );
    }
    results.sort((a, b) => b.totalScore - a.totalScore || a.distanceToPickupKm - b.distanceToPickupKm);
  }

  // ── إجراءات الضغطة الواحدة ──────────────────────────
  private attachActions(r: MatchResult, req: ShipmentRequest): void {
    r.actions = [
      {
        code: "BOOK_NOW", labelAr: "احجز الآن", primary: true,
        enabled: !r.advanceBookingOnly,
      },
      { code: "BOOK_LATER", labelAr: "احجز لاحقاً", primary: false, enabled: true },
      {
        code: "SHOW_PRICE", labelAr: "تفصيل السعر", primary: false, enabled: true,
        payload: {
          lines: asLines(r.price).map((l) => ({ label: l.label, amount: String(l.amount) })),
          net: String(r.price.net),
          vat: String(r.price.vat),
          total: String(r.price.total),
        },
      },
      {
        code: "SHOW_RATING", labelAr: "التقييم", primary: false, enabled: true,
        payload: {
          composite: String(r.reputation.composite),
          badge: badgeAr(r.reputation),
          confidence: r.reputation.confidence,
          samples: r.reputation.sampleCount,
          dimensions: Object.fromEntries(
            Object.entries(r.reputation.dimensionScores).map(([k, v]) => [k, String(v)])
          ),
        },
      },
      {
        code: "SHOW_ETA", labelAr: "وقت الوصول", primary: false, enabled: true,
        payload: {
          toPickupHours: String(r.etaToPickupHours),
          distanceKm: String(r.distanceToPickupKm),
        },
      },
      {
        code: "CONTACT", labelAr: "تواصل", primary: false,
        enabled: r.ownerTenantId !== req.tenantId,
      },
      { code: "TRACK_LIVE", labelAr: "تتبع مباشر", primary: false, enabled: true },
    ];
  }

  // ── الواجهة العامة ──────────────────────────────────
  match(
    req: ShipmentRequest,
    assets: AssetRecord[],
    relations: Map<string, Relation>,
    reputations: Map<string, ReputationProfile>,
    openDemandCount = 0
  ): MatchResponse {
    const exclusions: Exclusion[] = [];
    const survivors: Array<{ a: AssetRecord; km: number; hrs: number; advanceOnly: boolean }> = [];

    for (const a of assets) {
      const capWhy = this.passCapability(req, a);
      if (capWhy) {
        exclusions.push({ assetId: a.assetId, plateNo: a.plateNo, stage: ExclusionStage.CAPABILITY, reasonAr: capWhy });
        continue;
      }

      const rel = relations.get(a.ownerTenantId) ?? Relation.MARKET;
      const { reason: visWhy, advanceOnly } = this.passVisibility(req, a, rel);
      if (visWhy) {
        exclusions.push({ assetId: a.assetId, plateNo: a.plateNo, stage: ExclusionStage.VISIBILITY, reasonAr: visWhy });
        continue;
      }

      const { reason: geoWhy, km, hrs } = this.passGeography(req, a);
      if (geoWhy) {
        exclusions.push({ assetId: a.assetId, plateNo: a.plateNo, stage: ExclusionStage.GEOGRAPHY, reasonAr: geoWhy });
        continue;
      }

      const capWhy2 = this.passCapacity(req, a);
      if (capWhy2) {
        exclusions.push({ assetId: a.assetId, plateNo: a.plateNo, stage: ExclusionStage.CAPACITY, reasonAr: capWhy2 });
        continue;
      }

      survivors.push({ a, km, hrs, advanceOnly });
    }

    const zone = zoneOf(this.zones, req.origin);
    const signal: MarketSignal = {
      supplyCount: survivors.length,
      demandCount: openDemandCount,
      zoneCode: zone?.zoneCode ?? "UNZONED",
    };

    const tripKm = q(this.router.distanceKm(req.origin, req.destination));
    const results: MatchResult[] = [];

    for (const { a, km, hrs, advanceOnly } of survivors) {
      if (!TARIFF_TABLE[a.bodyCode]) {
        exclusions.push({
          assetId: a.assetId, plateNo: a.plateNo,
          stage: ExclusionStage.TARIFF,
          reasonAr: `لا تعرفة مسجّلة لفئة ${a.bodyCode}`,
        });
        continue;
      }

      const priceInputs: PriceInputs = {
        bodyCode: a.bodyCode,
        distanceKm: tripKm,
        signal,
        reeferHours: req.reeferHours,
        waitingHours: req.expectedWaitingHours,
        overnightNights: req.overnightNights,
      };
      const price = quote(priceInputs);

      const defaultRep: ReputationProfile = {
        entityId: a.ownerTenantId,
        composite: 4.0,
        dimensionScores: { satisfaction: 4.0, speed: 4.0, delivery: 4.0, engagement: 4.0 },
        sampleCount: 0,
        confidence: "low",
      };
      const rep = reputations.get(a.ownerTenantId) ?? defaultRep;

      results.push({
        assetId: a.assetId,
        plateNo: a.plateNo,
        ownerTenantId: a.ownerTenantId,
        bodyCode: a.bodyCode,
        distanceToPickupKm: km,
        etaToPickupHours: hrs,
        tripDistanceKm: tripKm,
        price,
        reputation: rep,
        advanceBookingOnly: advanceOnly,
        freeAtHours: advanceOnly ? a.freeAtHours : 0,
        proximityScore: 0,
        reputationScore: 0,
        priceScore: 0,
        readinessScore: 0,
        totalScore: 0,
        actions: [],
      });
    }

    this.score(results);
    for (const r of results) this.attachActions(r, req);

    return {
      requestId: req.requestId,
      matches: results,
      exclusions,
      marketSignal: signal,
      isPriceEstimate: this.router.isEstimate,
      searchedCount: assets.length,
    };
  }
}
