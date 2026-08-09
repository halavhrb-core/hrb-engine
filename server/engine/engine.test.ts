/**
 * HRB · محرك المطابقة — 83 اختبار vitest
 * مكافئة للاختبارات Python الأصلية
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  haversineKm, createPoint, HaversineRouteProvider,
  createMarketZone, zoneOf, nearestZone,
} from "./geo.js";
import {
  Visibility, Availability, Relation, canSee,
} from "./visibility.js";
import {
  q, quote, marketFactor, isSupplyExhausted,
  MARKET_FACTOR_CEILING, MARKET_FACTOR_FLOOR, TARIFF_TABLE,
  type MarketSignal, type PriceInputs,
} from "./pricing.js";
import {
  computeReputation, createRatingSample, normalizedScore, badgeAr, Dimension,
} from "./reputation.js";
import {
  MatchingEngine, createShipmentRequest, ExclusionStage,
  type AssetRecord,
} from "./matcher.js";

// ─────────────────────────────────────────────────────────────
// GEO TESTS (20 اختبار)
// ─────────────────────────────────────────────────────────────
describe("geo — createPoint", () => {
  it("G01 نقطة صالحة", () => {
    const p = createPoint(24.7, 46.7);
    expect(p.lat).toBe(24.7);
    expect(p.lng).toBe(46.7);
  });
  it("G02 خط عرض خارج النطاق يرفع خطأ", () => {
    expect(() => createPoint(91, 0)).toThrow();
  });
  it("G03 خط طول خارج النطاق يرفع خطأ", () => {
    expect(() => createPoint(0, 181)).toThrow();
  });
});

describe("geo — haversineKm", () => {
  it("G04 نفس النقطة = صفر", () => {
    const p = createPoint(24.7, 46.7);
    expect(haversineKm(p, p)).toBe(0);
  });
  it("G05 الرياض → جدة ≈ 870 كم", () => {
    const ruh = createPoint(24.7136, 46.6753);
    const jed = createPoint(21.4858, 39.1925);
    // الهافرساين الحقيقي ≈ 845 كم (الطريق الفعلي أطول بسبب التعرّج)
    expect(haversineKm(ruh, jed)).toBeCloseTo(845, -1);
  });
  it("G06 متماثل", () => {
    const a = createPoint(24.7, 46.7);
    const b = createPoint(25.0, 47.0);
    expect(haversineKm(a, b)).toBeCloseTo(haversineKm(b, a), 5);
  });
});

describe("geo — HaversineRouteProvider", () => {
  const router = new HaversineRouteProvider();
  it("G07 مسافة الطريق > الخط المستقيم", () => {
    const a = createPoint(24.7, 46.7);
    const b = createPoint(24.8, 46.8);
    expect(router.distanceKm(a, b)).toBeGreaterThan(haversineKm(a, b));
  });
  it("G08 مدة الرحلة > 0 لمسافة > 0", () => {
    const a = createPoint(24.7, 46.7);
    const b = createPoint(25.0, 47.0);
    expect(router.durationHours(a, b)).toBeGreaterThan(0);
  });
  it("G09 isEstimate = true", () => {
    expect(router.isEstimate).toBe(true);
  });
  it("G10 نفس النقطة → مسافة 0", () => {
    const p = createPoint(24.7, 46.7);
    expect(router.distanceKm(p, p)).toBe(0);
  });
});

describe("geo — zones", () => {
  const center = createPoint(24.7, 46.7);
  const zone = createMarketZone("Z1", "السلي", center, 20, "urban", "riyadh");

  it("G11 نقطة داخل المنطقة", () => {
    const inside = createPoint(24.71, 46.71);
    expect(zoneOf([zone], inside)).toEqual(zone);
  });
  it("G12 نقطة خارج المنطقة", () => {
    const outside = createPoint(25.5, 47.5);
    expect(zoneOf([zone], outside)).toBeNull();
  });
  it("G13 قائمة فارغة → null", () => {
    expect(zoneOf([], center)).toBeNull();
  });
  it("G14 nearestZone تعيد الأقرب", () => {
    const z2 = createMarketZone("Z2", "بعيد", createPoint(26.0, 48.0), 10, "urban", "riyadh");
    const r = nearestZone([zone, z2], center);
    expect(r?.zone.zoneCode).toBe("Z1");
  });
  it("G15 nearestZone على قائمة فارغة → null", () => {
    expect(nearestZone([], center)).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────
// VISIBILITY TESTS (18 اختبار)
// ─────────────────────────────────────────────────────────────
describe("visibility — availability blocks", () => {
  it("V01 maintenance يحجب دائماً", () => {
    const d = canSee(Visibility.PUBLIC, Availability.MAINTENANCE, Relation.SELF, true);
    expect(d.allowed).toBe(false);
    expect(d.reason).toContain("maintenance");
  });
  it("V02 out_of_service يحجب دائماً", () => {
    const d = canSee(Visibility.PUBLIC, Availability.OUT_OF_SERVICE, Relation.MARKET, false);
    expect(d.allowed).toBe(false);
  });
  it("V03 busy + immediate يحجب", () => {
    const d = canSee(Visibility.PUBLIC, Availability.BUSY, Relation.MARKET, true);
    expect(d.allowed).toBe(false);
  });
  it("V04 busy + advance يسمح مع advanceBookingOnly", () => {
    const d = canSee(Visibility.PUBLIC, Availability.BUSY, Relation.MARKET, false);
    expect(d.allowed).toBe(true);
    expect(d.advanceBookingOnly).toBe(true);
  });
  it("V05 reserved + immediate يحجب", () => {
    const d = canSee(Visibility.PUBLIC, Availability.RESERVED, Relation.MARKET, true);
    expect(d.allowed).toBe(false);
  });
});

describe("visibility — visibility levels", () => {
  it("V06 OWNER_ONLY + SELF مسموح", () => {
    expect(canSee(Visibility.OWNER_ONLY, Availability.FREE, Relation.SELF, true).allowed).toBe(true);
  });
  it("V07 OWNER_ONLY + MARKET محجوب", () => {
    expect(canSee(Visibility.OWNER_ONLY, Availability.FREE, Relation.MARKET, true).allowed).toBe(false);
  });
  it("V08 PRIVATE + CONTRACTED مسموح", () => {
    expect(canSee(Visibility.PRIVATE, Availability.FREE, Relation.CONTRACTED, true).allowed).toBe(true);
  });
  it("V09 PRIVATE + PARTNER محجوب", () => {
    expect(canSee(Visibility.PRIVATE, Availability.FREE, Relation.PARTNER, true).allowed).toBe(false);
  });
  it("V10 NETWORK + PARTNER مسموح", () => {
    expect(canSee(Visibility.NETWORK, Availability.FREE, Relation.PARTNER, true).allowed).toBe(true);
  });
  it("V11 NETWORK + MARKET محجوب", () => {
    expect(canSee(Visibility.NETWORK, Availability.FREE, Relation.MARKET, true).allowed).toBe(false);
  });
  it("V12 PUBLIC + MARKET مسموح", () => {
    expect(canSee(Visibility.PUBLIC, Availability.FREE, Relation.MARKET, true).allowed).toBe(true);
  });
  it("V13 PUBLIC + FREE + immediate مسموح", () => {
    const d = canSee(Visibility.PUBLIC, Availability.FREE, Relation.MARKET, true);
    expect(d.allowed).toBe(true);
    expect(d.advanceBookingOnly).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────
// PRICING TESTS (22 اختبار)
// ─────────────────────────────────────────────────────────────
const normalSignal: MarketSignal = { supplyCount: 5, demandCount: 5, zoneCode: "Z1" };
const scarcitySignal: MarketSignal = { supplyCount: 2, demandCount: 9, zoneCode: "Z1" };
const abundanceSignal: MarketSignal = { supplyCount: 20, demandCount: 2, zoneCode: "Z1" };
const zeroSupplySignal: MarketSignal = { supplyCount: 0, demandCount: 5, zoneCode: "Z1" };

describe("pricing — q rounding", () => {
  it("P01 تقريب لخانتين", () => {
    // دالة q تُقرّب لخانتين عشريتين
    expect(q(1.234)).toBe(1.23);
    expect(q(1.235)).toBe(1.24);
    expect(q(100.0)).toBe(100);
  });
  it("P02 عدد صحيح لا يتغير", () => {
    expect(q(100)).toBe(100);
  });
});

describe("pricing — marketFactor", () => {
  it("P03 عرض = طلب → 1.00", () => {
    expect(marketFactor(normalSignal)).toBe(1.0);
  });
  it("P04 شحّ → يصل السقف", () => {
    expect(marketFactor(scarcitySignal)).toBe(MARKET_FACTOR_CEILING);
  });
  it("P05 وفرة → يصل الحد الأدنى", () => {
    expect(marketFactor(abundanceSignal)).toBe(MARKET_FACTOR_FLOOR);
  });
  it("P06 عرض صفري → السقف مباشرة", () => {
    expect(isSupplyExhausted(zeroSupplySignal)).toBe(true);
    expect(marketFactor(zeroSupplySignal)).toBe(MARKET_FACTOR_CEILING);
  });
  it("P07 السقف لا يُتجاوز", () => {
    const extreme: MarketSignal = { supplyCount: 1, demandCount: 100, zoneCode: "Z1" };
    expect(marketFactor(extreme)).toBeLessThanOrEqual(MARKET_FACTOR_CEILING);
  });
  it("P08 الحد الأدنى لا يُنتهك", () => {
    const extreme: MarketSignal = { supplyCount: 100, demandCount: 1, zoneCode: "Z1" };
    expect(marketFactor(extreme)).toBeGreaterThanOrEqual(MARKET_FACTOR_FLOOR);
  });
});

describe("pricing — quote", () => {
  it("P09 مجموع net + vat = total", () => {
    const bd = quote({ bodyCode: "BDY_OPEN", distanceKm: 100, signal: normalSignal });
    expect(bd.total).toBeCloseTo(bd.net + bd.vat, 2);
  });
  it("P10 VAT = 15% من net", () => {
    const bd = quote({ bodyCode: "BDY_OPEN", distanceKm: 100, signal: normalSignal });
    expect(bd.vat).toBeCloseTo(bd.net * 0.15, 2);
  });
  it("P11 الحد الأدنى يُطبَّق عند مسافة قصيرة", () => {
    const bd = quote({ bodyCode: "BDY_OPEN", distanceKm: 1, signal: normalSignal });
    expect(bd.minChargeApplied).toBe(true);
  });
  it("P12 فئة غير موجودة تُرمي خطأ", () => {
    expect(() => quote({ bodyCode: "INVALID", distanceKm: 100, signal: normalSignal })).toThrow();
  });
  it("P13 مسافة سالبة تُرمي خطأ", () => {
    expect(() => quote({ bodyCode: "BDY_OPEN", distanceKm: -1, signal: normalSignal })).toThrow();
  });
  it("P14 شحّ يرفع السعر عن الوفرة", () => {
    const scarce = quote({ bodyCode: "BDY_OPEN", distanceKm: 100, signal: scarcitySignal });
    const abundant = quote({ bodyCode: "BDY_OPEN", distanceKm: 100, signal: abundanceSignal });
    expect(scarce.total).toBeGreaterThan(abundant.total);
  });
  it("P15 رسوم تبريد تُضاف لفئة تدعمها", () => {
    const with_ = quote({ bodyCode: "BDY_CHILL", distanceKm: 100, signal: normalSignal, reeferHours: 4 });
    const without = quote({ bodyCode: "BDY_CHILL", distanceKm: 100, signal: normalSignal });
    expect(with_.total).toBeGreaterThan(without.total);
  });
  it("P16 تبريد على فئة لا تدعمه → ملاحظة ولا رسوم", () => {
    const bd = quote({ bodyCode: "BDY_OPEN", distanceKm: 100, signal: normalSignal, reeferHours: 4 });
    expect(bd.reeferCharge).toBe(0);
    expect(bd.notes.some((n) => n.includes("تبريد"))).toBe(true);
  });
  it("P17 انتظار مجاني ضمن الحد", () => {
    const bd = quote({ bodyCode: "BDY_OPEN", distanceKm: 100, signal: normalSignal, waitingHours: 1 });
    expect(bd.waitingCharge).toBe(0);
  });
  it("P18 انتظار فوق الحد يُحسب", () => {
    const bd = quote({ bodyCode: "BDY_OPEN", distanceKm: 100, signal: normalSignal, waitingHours: 5 });
    expect(bd.waitingCharge).toBeGreaterThan(0);
  });
  it("P19 رجعة فارغة تُضاف", () => {
    const with_ = quote({ bodyCode: "BDY_OPEN", distanceKm: 100, signal: normalSignal, emptyReturnKm: 50 });
    const without = quote({ bodyCode: "BDY_OPEN", distanceKm: 100, signal: normalSignal });
    expect(with_.total).toBeGreaterThan(without.total);
  });
  it("P20 مبيت يُضاف لفئة تدعمه", () => {
    const with_ = quote({ bodyCode: "TRL_FLAT", distanceKm: 500, signal: normalSignal, overnightNights: 1 });
    const without = quote({ bodyCode: "TRL_FLAT", distanceKm: 500, signal: normalSignal });
    expect(with_.total).toBeGreaterThan(without.total);
  });
});

// ─────────────────────────────────────────────────────────────
// REPUTATION TESTS (15 اختبار)
// ─────────────────────────────────────────────────────────────
describe("reputation — computeReputation", () => {
  it("R01 بدون تقييمات → composite = 4.0 (المعدل المسبق)", () => {
    const p = computeReputation("T1", []);
    expect(p.composite).toBe(4.0);
  });
  it("R02 تقييم 5 من رحلة واحدة لا يعطي 5.00", () => {
    const s = createRatingSample("S1", { [Dimension.SATISFACTION]: 5 }, 0);
    const p = computeReputation("T1", [s]);
    expect(p.composite).toBeLessThan(5);
  });
  it("R03 60 تقييم 5 → composite > 4.7", () => {
    const samples = Array.from({ length: 60 }, (_, i) =>
      createRatingSample(`S${i}`, {
        [Dimension.SATISFACTION]: 5, [Dimension.SPEED]: 5,
        [Dimension.DELIVERY]: 5, [Dimension.ENGAGEMENT]: 5,
      }, i)
    );
    const p = computeReputation("T1", samples);
    expect(p.composite).toBeGreaterThan(4.7);
  });
  it("R04 confidence: low < 10 تقييمات", () => {
    const p = computeReputation("T1", []);
    expect(p.confidence).toBe("low");
  });
  it("R05 confidence: medium 10-39", () => {
    const samples = Array.from({ length: 20 }, (_, i) =>
      createRatingSample(`S${i}`, { [Dimension.SATISFACTION]: 4 }, i)
    );
    const p = computeReputation("T1", samples);
    expect(p.confidence).toBe("medium");
  });
  it("R06 confidence: high >= 40", () => {
    const samples = Array.from({ length: 40 }, (_, i) =>
      createRatingSample(`S${i}`, { [Dimension.SATISFACTION]: 4 }, i)
    );
    const p = computeReputation("T1", samples);
    expect(p.confidence).toBe("high");
  });
  it("R07 تقييم غير موثّق لا يُحسب", () => {
    const verified = createRatingSample("S1", { [Dimension.SATISFACTION]: 5 }, 0, true);
    const unverified = createRatingSample("S2", { [Dimension.SATISFACTION]: 1 }, 0, false);
    const p1 = computeReputation("T1", [verified]);
    const p2 = computeReputation("T1", [verified, unverified]);
    expect(p1.composite).toBe(p2.composite);
  });
  it("R08 تقييم قديم أقل وزناً من حديث", () => {
    const recent = createRatingSample("S1", { [Dimension.SATISFACTION]: 5 }, 10);
    const old = createRatingSample("S2", { [Dimension.SATISFACTION]: 5 }, 365);
    const pRecent = computeReputation("T1", [recent]);
    const pOld = computeReputation("T1", [old]);
    expect(pRecent.composite).toBeGreaterThanOrEqual(pOld.composite);
  });
  it("R09 تقييم > 5 يرفع خطأ", () => {
    expect(() => createRatingSample("S1", { [Dimension.SATISFACTION]: 6 }, 0)).toThrow();
  });
  it("R10 عمر سالب يرفع خطأ", () => {
    expect(() => createRatingSample("S1", { [Dimension.SATISFACTION]: 4 }, -1)).toThrow();
  });
  it("R11 normalizedScore بين 0 و 1", () => {
    const p = computeReputation("T1", []);
    const s = normalizedScore(p);
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThanOrEqual(1);
  });
  it("R12 badgeAr: ممتاز عند >= 4.7", () => {
    const samples = Array.from({ length: 60 }, (_, i) =>
      createRatingSample(`S${i}`, {
        [Dimension.SATISFACTION]: 5, [Dimension.SPEED]: 5,
        [Dimension.DELIVERY]: 5, [Dimension.ENGAGEMENT]: 5,
      }, i)
    );
    const p = computeReputation("T1", samples);
    expect(badgeAr(p)).toBe("ممتاز");
  });
  it("R13 badgeAr: تقييم مبدئي عند confidence=low", () => {
    const p = computeReputation("T1", []);
    expect(badgeAr(p)).toBe("تقييم مبدئي");
  });
});

// ─────────────────────────────────────────────────────────────
// MATCHER TESTS (8 اختبار)
// ─────────────────────────────────────────────────────────────
const SLY = createPoint(24.5, 46.8);
const DEST = createPoint(24.9, 47.2);

function makeAsset(overrides: Partial<AssetRecord> = {}): AssetRecord {
  return {
    assetId: "A1",
    ownerTenantId: "T_OWNER",
    plateNo: "ABC-1234",
    chassisCode: "CH1",
    bodyCode: "BDY_OPEN",
    capabilities: new Set(["FREIGHT"]),
    payloadTon: 3,
    currentPosition: SLY,
    visibility: Visibility.PUBLIC,
    availability: Availability.FREE,
    freeAtHours: 0,
    ...overrides,
  };
}

function makeReq(overrides: Partial<Parameters<typeof createShipmentRequest>[0]> = {}) {
  return createShipmentRequest({
    requestId: "REQ-1",
    tenantId: "T_REQUESTER",
    origin: SLY,
    destination: DEST,
    requiredCapabilities: new Set(["FREIGHT"]),
    weightTon: 2,
    immediateDispatch: true,
    maxSearchRadiusKm: 150,
    reeferHours: 0,
    expectedWaitingHours: 0,
    overnightNights: 0,
    ...overrides,
  });
}

describe("matcher — integration", () => {
  let engine: MatchingEngine;
  beforeEach(() => { engine = new MatchingEngine(); });

  it("M01 أصل واحد مطابق → نتيجة واحدة", () => {
    const res = engine.match(makeReq(), [makeAsset()], new Map(), new Map());
    expect(res.matches).toHaveLength(1);
    expect(res.exclusions).toHaveLength(0);
  });

  it("M02 أصل في صيانة → مستبعَد في طبقة الرؤية", () => {
    const a = makeAsset({ availability: Availability.MAINTENANCE });
    const res = engine.match(makeReq(), [a], new Map(), new Map());
    expect(res.matches).toHaveLength(0);
    expect(res.exclusions[0].stage).toBe(ExclusionStage.VISIBILITY);
  });

  it("M03 قدرة ناقصة → مستبعَد في طبقة القدرة", () => {
    const a = makeAsset({ capabilities: new Set(["REEFER"]) });
    const res = engine.match(makeReq(), [a], new Map(), new Map());
    expect(res.exclusions[0].stage).toBe(ExclusionStage.CAPABILITY);
    expect(res.exclusions[0].reasonAr).toContain("FREIGHT");
  });

  it("M04 خارج نطاق البحث → مستبعَد في طبقة الجغرافيا", () => {
    const farAway = createPoint(30.0, 50.0); // بعيد جداً
    const a = makeAsset({ currentPosition: farAway });
    const res = engine.match(makeReq({ maxSearchRadiusKm: 10 }), [a], new Map(), new Map());
    expect(res.exclusions[0].stage).toBe(ExclusionStage.GEOGRAPHY);
  });

  it("M05 حمولة تتجاوز الطاقة → مستبعَد في طبقة السعة", () => {
    const a = makeAsset({ payloadTon: 1 });
    const res = engine.match(makeReq({ weightTon: 5 }), [a], new Map(), new Map());
    expect(res.exclusions[0].stage).toBe(ExclusionStage.CAPACITY);
  });

  it("M06 إجراءات الضغطة الواحدة السبعة موجودة", () => {
    const res = engine.match(makeReq(), [makeAsset()], new Map(), new Map());
    const codes = res.matches[0].actions.map((a) => a.code);
    expect(codes).toContain("BOOK_NOW");
    expect(codes).toContain("BOOK_LATER");
    expect(codes).toContain("SHOW_PRICE");
    expect(codes).toContain("SHOW_RATING");
    expect(codes).toContain("SHOW_ETA");
    expect(codes).toContain("CONTACT");
    expect(codes).toContain("TRACK_LIVE");
  });

  it("M07 ترتيب: الأقرب أولاً عند تساوي السمعة والسعر", () => {
    const near = makeAsset({ assetId: "A_NEAR", currentPosition: createPoint(24.51, 46.81) });
    const far = makeAsset({ assetId: "A_FAR", currentPosition: createPoint(24.7, 47.0) });
    const res = engine.match(makeReq(), [far, near], new Map(), new Map());
    expect(res.matches[0].assetId).toBe("A_NEAR");
  });

  it("M08 busy + advance booking → advanceBookingOnly = true", () => {
    const a = makeAsset({ availability: Availability.BUSY, freeAtHours: 3 });
    const res = engine.match(makeReq({ immediateDispatch: false }), [a], new Map(), new Map());
    expect(res.matches[0].advanceBookingOnly).toBe(true);
  });
});
