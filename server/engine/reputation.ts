/**
 * HRB · محرك المطابقة — السمعة
 * تخفيف بايزي + ترجيح زمني + أربعة أبعاد
 */

export enum Dimension {
  SATISFACTION = "satisfaction",
  SPEED = "speed",
  DELIVERY = "delivery",
  ENGAGEMENT = "engagement",
}

const PRIOR_MEAN = 4.0;
const PRIOR_WEIGHT = 10;
const DECAY_HALF_LIFE_DAYS = 180;

export interface RatingSample {
  sampleId: string;
  scores: Partial<Record<Dimension, number>>;
  ageDays: number;
  verified: boolean;
}

export function createRatingSample(
  sampleId: string,
  scores: Partial<Record<Dimension, number>>,
  ageDays: number,
  verified = true
): RatingSample {
  if (ageDays < 0) throw new Error("عمر التقييم لا يكون سالباً");
  for (const v of Object.values(scores)) {
    if (v !== undefined && v > 5) throw new Error("التقييم لا يتجاوز 5");
  }
  return { sampleId, scores, ageDays, verified };
}

export interface ReputationProfile {
  entityId: string;
  composite: number;
  dimensionScores: Record<Dimension, number>;
  sampleCount: number;
  confidence: "low" | "medium" | "high";
}

function timeWeight(ageDays: number): number {
  return Math.pow(0.5, ageDays / DECAY_HALF_LIFE_DAYS);
}

export function computeReputation(
  entityId: string,
  samples: RatingSample[]
): ReputationProfile {
  const verified = samples.filter((s) => s.verified);

  const dimScores: Record<Dimension, number> = {
    [Dimension.SATISFACTION]: PRIOR_MEAN,
    [Dimension.SPEED]: PRIOR_MEAN,
    [Dimension.DELIVERY]: PRIOR_MEAN,
    [Dimension.ENGAGEMENT]: PRIOR_MEAN,
  };

  for (const dim of Object.values(Dimension)) {
    let weightedSum = PRIOR_MEAN * PRIOR_WEIGHT;
    let totalWeight = PRIOR_WEIGHT;
    for (const s of verified) {
      const v = s.scores[dim];
      if (v !== undefined) {
        const w = timeWeight(s.ageDays);
        weightedSum += v * w;
        totalWeight += w;
      }
    }
    dimScores[dim] = q2(weightedSum / totalWeight);
  }

  const composite = q2(
    Object.values(dimScores).reduce((a, b) => a + b, 0) / 4
  );

  const n = verified.length;
  const confidence: "low" | "medium" | "high" =
    n < 10 ? "low" : n < 40 ? "medium" : "high";

  return { entityId, composite, dimensionScores: dimScores, sampleCount: n, confidence };
}

function q2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function normalizedScore(p: ReputationProfile): number {
  // 0-5 → 0-1
  return q2(Math.max(0, Math.min(1, (p.composite - 1) / 4)));
}

export function badgeAr(p: ReputationProfile): string {
  if (p.confidence === "low") return "تقييم مبدئي";
  if (p.composite >= 4.7) return "ممتاز";
  if (p.composite >= 4.0) return "جيد جداً";
  if (p.composite >= 3.0) return "جيد";
  return "يحتاج تحسيناً";
}

