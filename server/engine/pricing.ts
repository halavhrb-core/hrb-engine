/**
 * HRB · محرك المطابقة — التسعير
 * كل المال بـ number مقرَّب لـ 2 خانة عشرية. لا float مباشر في مسارات المال.
 *
 * ⚠ TARIFF_TABLE: أرقام هيكلية للاختبار — تُستبدل ببيانات السوق الحقيقية.
 */

const VAT_RATE = 0.15;
export const MARKET_FACTOR_FLOOR = 0.80;
export const MARKET_FACTOR_CEILING = 1.60;

/** تقريب لخانتين عشريتين */
export function q(v: number): number {
  return Math.round(v * 100) / 100;
}

export enum PriceBasis {
  PER_KM = "per_km",
  PER_TRIP = "per_trip",
  PER_TON_KM = "per_ton_km",
  PER_HOUR = "per_hour",
}

export interface Tariff {
  bodyCode: string;
  labelAr: string;
  basis: PriceBasis;
  baseFee: number;
  rate: number;
  minCharge: number;
  reeferPerHour: number;
  waitingFreeHours: number;
  waitingPerHour: number;
  overnightFee: number;
}

function t(
  bodyCode: string, labelAr: string, basis: PriceBasis,
  baseFee: number, rate: number, minCharge: number,
  reeferPerHour = 0, waitingFreeHours = 2,
  waitingPerHour = 0, overnightFee = 0
): Tariff {
  return { bodyCode, labelAr, basis, baseFee, rate, minCharge,
           reeferPerHour, waitingFreeHours, waitingPerHour, overnightFee };
}

// ⚠ PLACEHOLDER — أرقام هيكلية للاختبار فقط
export const TARIFF_TABLE: Record<string, Tariff> = {
  BDY_OPEN:     t("BDY_OPEN",     "دينا صندوق مفتوح",    PriceBasis.PER_KM, 120, 3.20, 250,  0, 2, 40, 0),
  BDY_CLOSED:   t("BDY_CLOSED",   "دينا صندوق مغلق",     PriceBasis.PER_KM, 140, 3.50, 280,  0, 2, 45, 0),
  BDY_FURNITURE:t("BDY_FURNITURE","دينا عفش",             PriceBasis.PER_KM, 180, 3.80, 350,  0, 2, 60, 0),
  BDY_CHILL:    t("BDY_CHILL",    "دينا ثلاجة تبريد",    PriceBasis.PER_KM, 200, 4.40, 420, 35, 2, 55, 0),
  BDY_FREEZE:   t("BDY_FREEZE",   "دينا ثلاجة تجميد",    PriceBasis.PER_KM, 230, 4.90, 480, 45, 2, 55, 0),
  BDY_TOW_FULL: t("BDY_TOW_FULL", "سطحة هيدروليك",       PriceBasis.PER_KM, 150, 4.20, 300,  0, 2, 70, 0),
  TRL_FLAT:     t("TRL_FLAT",     "مقطورة سطحة",         PriceBasis.PER_KM, 400, 5.60, 1200, 0, 2, 90, 350),
  TRL_REEFER:   t("TRL_REEFER",   "مقطورة ثلاجة",        PriceBasis.PER_KM, 550, 7.10, 1800,75, 2,110, 450),
  TRL_TIP_H:    t("TRL_TIP_H",    "مقطورة قلاب ثقيل",    PriceBasis.PER_KM, 450, 6.20, 1400, 0, 2, 95, 380),
  TRL_LOWBED3:  t("TRL_LOWBED3",  "لوبد 3 محاور",        PriceBasis.PER_KM, 900, 9.40, 2800, 0, 2,140, 600),
};

export interface MarketSignal {
  supplyCount: number;
  demandCount: number;
  zoneCode: string;
}

export function isSupplyExhausted(s: MarketSignal): boolean {
  return s.supplyCount <= 0;
}

export function marketFactor(signal: MarketSignal): number {
  if (isSupplyExhausted(signal)) return MARKET_FACTOR_CEILING;
  const ratio = signal.demandCount / signal.supplyCount;
  const factor = 1.0 + (ratio - 1.0) * 0.25;
  return q(Math.max(MARKET_FACTOR_FLOOR, Math.min(MARKET_FACTOR_CEILING, factor)));
}

export interface PriceBreakdown {
  bodyCode: string;
  distanceKm: number;
  baseFee: number;
  distanceCharge: number;
  subtotalBeforeMarket: number;
  marketFactor: number;
  marketAdjustment: number;
  reeferCharge: number;
  waitingCharge: number;
  overnightCharge: number;
  emptyReturnCharge: number;
  minChargeApplied: boolean;
  net: number;
  vat: number;
  total: number;
  notes: string[];
}

export function asLines(bd: PriceBreakdown): Array<{ label: string; amount: number }> {
  const lines: Array<{ label: string; amount: number }> = [
    { label: "رسم أساسي", amount: bd.baseFee },
    { label: `مسافة ${bd.distanceKm} كم`, amount: bd.distanceCharge },
  ];
  if (bd.marketAdjustment !== 0) {
    lines.push({
      label: bd.marketAdjustment > 0 ? "تعديل السوق (شحّ)" : "تعديل السوق (وفرة)",
      amount: bd.marketAdjustment,
    });
  }
  if (bd.reeferCharge) lines.push({ label: "تشغيل التبريد", amount: bd.reeferCharge });
  if (bd.waitingCharge) lines.push({ label: "انتظار", amount: bd.waitingCharge });
  if (bd.overnightCharge) lines.push({ label: "مبيت", amount: bd.overnightCharge });
  if (bd.emptyReturnCharge) lines.push({ label: "رجعة فارغة", amount: bd.emptyReturnCharge });
  return lines;
}

export interface PriceInputs {
  bodyCode: string;
  distanceKm: number;
  signal: MarketSignal;
  reeferHours?: number;
  waitingHours?: number;
  overnightNights?: number;
  emptyReturnKm?: number;
}

export function quote(inp: PriceInputs): PriceBreakdown {
  const tariff = TARIFF_TABLE[inp.bodyCode];
  if (!tariff) throw new Error(`لا تعرفة مسجّلة للفئة: ${inp.bodyCode}`);

  const dist = q(inp.distanceKm);
  if (dist < 0) throw new Error("مسافة سالبة");

  const baseFee = q(tariff.baseFee);
  const distanceCharge = q(dist * tariff.rate);
  const subtotal = q(baseFee + distanceCharge);
  const mf = marketFactor(inp.signal);
  const adjusted = q(subtotal * mf);
  const adjustment = q(adjusted - subtotal);

  const bd: PriceBreakdown = {
    bodyCode: inp.bodyCode,
    distanceKm: dist,
    baseFee,
    distanceCharge,
    subtotalBeforeMarket: subtotal,
    marketFactor: mf,
    marketAdjustment: adjustment,
    reeferCharge: 0,
    waitingCharge: 0,
    overnightCharge: 0,
    emptyReturnCharge: 0,
    minChargeApplied: false,
    net: 0,
    vat: 0,
    total: 0,
    notes: [],
  };

  let running = adjusted;

  const reeferHours = inp.reeferHours ?? 0;
  if (reeferHours > 0) {
    if (tariff.reeferPerHour === 0) {
      bd.notes.push("طُلب تبريد على فئة لا تدعمه — أُهمل");
    } else {
      bd.reeferCharge = q(reeferHours * tariff.reeferPerHour);
      running = q(running + bd.reeferCharge);
    }
  }

  const waitingHours = inp.waitingHours ?? 0;
  const billableWait = Math.max(0, q(waitingHours - tariff.waitingFreeHours));
  if (billableWait > 0) {
    bd.waitingCharge = q(billableWait * tariff.waitingPerHour);
    running = q(running + bd.waitingCharge);
    bd.notes.push(`أول ${tariff.waitingFreeHours} ساعة انتظار مجانية`);
  }

  const overnightNights = inp.overnightNights ?? 0;
  if (overnightNights > 0 && tariff.overnightFee > 0) {
    bd.overnightCharge = q(overnightNights * tariff.overnightFee);
    running = q(running + bd.overnightCharge);
  }

  const emptyReturnKm = inp.emptyReturnKm ?? 0;
  if (emptyReturnKm > 0) {
    bd.emptyReturnCharge = q(emptyReturnKm * tariff.rate * 0.5);
    running = q(running + bd.emptyReturnCharge);
  }

  if (running < tariff.minCharge) {
    bd.minChargeApplied = true;
    bd.notes.push(`طُبّق الحد الأدنى ${tariff.minCharge}`);
    running = q(tariff.minCharge);
  }

  bd.net = running;
  bd.vat = q(running * VAT_RATE);
  bd.total = q(bd.net + bd.vat);
  return bd;
}
