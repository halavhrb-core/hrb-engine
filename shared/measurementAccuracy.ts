export const MEASUREMENT_SOURCES = [
  "LASER",
  "TAPE",
  "PLAN",
  "LIDAR",
  "AR",
] as const;

export type MeasurementSource = (typeof MEASUREMENT_SOURCES)[number];

export const DEFAULT_MEASUREMENT_TOLERANCE_PERCENT = 5;

export type MeasurementAccuracy = {
  referenceLengthM: number;
  observedLengthM: number;
  absoluteErrorM: number;
  relativeErrorPercent: number;
  tolerancePercent: number;
  withinTolerance: boolean;
};

function requirePositiveFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive finite number`);
  }
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function requiresSensorCalibration(source: MeasurementSource): boolean {
  return source === "LIDAR" || source === "AR";
}

export function calculateMeasurementAccuracy(
  referenceLengthM: number,
  observedLengthM: number,
  tolerancePercent = DEFAULT_MEASUREMENT_TOLERANCE_PERCENT,
): MeasurementAccuracy {
  requirePositiveFinite(referenceLengthM, "referenceLengthM");
  requirePositiveFinite(observedLengthM, "observedLengthM");
  requirePositiveFinite(tolerancePercent, "tolerancePercent");

  const absoluteErrorM = Math.abs(observedLengthM - referenceLengthM);
  const relativeErrorPercent = (absoluteErrorM / referenceLengthM) * 100;

  return {
    referenceLengthM: round(referenceLengthM, 4),
    observedLengthM: round(observedLengthM, 4),
    absoluteErrorM: round(absoluteErrorM, 4),
    relativeErrorPercent: round(relativeErrorPercent, 3),
    tolerancePercent: round(tolerancePercent, 3),
    withinTolerance: relativeErrorPercent <= tolerancePercent,
  };
}

export function calculateRectangularAreaM2(lengthM: number, widthM: number): number {
  requirePositiveFinite(lengthM, "lengthM");
  requirePositiveFinite(widthM, "widthM");
  return round(lengthM * widthM, 3);
}
