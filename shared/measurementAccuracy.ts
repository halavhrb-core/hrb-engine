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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

export type MeasurementCalibrationContext = {
  sessionId: string;
  zoneId: string;
};

export function isPersistedMeasurementCalibrationValid(
  source: unknown,
  auditReport: unknown,
  context?: MeasurementCalibrationContext,
): boolean {
  if (!MEASUREMENT_SOURCES.includes(source as MeasurementSource)) return false;
  if (!requiresSensorCalibration(source as MeasurementSource)) return true;
  if (!isRecord(auditReport)) return false;

  const calibration = auditReport.measurementCalibration;
  if (!isRecord(calibration) || !context) return false;
  if (
    calibration.source !== source ||
    calibration.unit !== "m" ||
    calibration.sessionId !== context.sessionId ||
    calibration.zoneId !== context.zoneId
  ) {
    return false;
  }
  if (
    calibration.tolerancePercent !== DEFAULT_MEASUREMENT_TOLERANCE_PERCENT ||
    calibration.withinTolerance !== true
  ) {
    return false;
  }

  const referenceLengthM = calibration.referenceLengthM;
  const observedLengthM = calibration.observedLengthM;
  if (
    typeof referenceLengthM !== "number" ||
    typeof observedLengthM !== "number"
  ) {
    return false;
  }

  try {
    const expected = calculateMeasurementAccuracy(referenceLengthM, observedLengthM);
    return (
      expected.withinTolerance &&
      calibration.referenceLengthM === expected.referenceLengthM &&
      calibration.observedLengthM === expected.observedLengthM &&
      calibration.absoluteErrorM === expected.absoluteErrorM &&
      calibration.relativeErrorPercent === expected.relativeErrorPercent
    );
  } catch {
    return false;
  }
}

export function calculateRectangularAreaM2(lengthM: number, widthM: number): number {
  requirePositiveFinite(lengthM, "lengthM");
  requirePositiveFinite(widthM, "widthM");
  return round(lengthM * widthM, 3);
}
