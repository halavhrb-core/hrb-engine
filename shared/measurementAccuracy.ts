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
  dimensions: MeasurementDimensions;
};

export type MeasurementDimensions = {
  lengthM: number;
  widthM: number;
  heightM: number | null;
  areaM2: number;
};

export function normalizeMeasurementDimensions(
  dimensions: MeasurementDimensions,
): MeasurementDimensions {
  requirePositiveFinite(dimensions.lengthM, "lengthM");
  requirePositiveFinite(dimensions.widthM, "widthM");
  requirePositiveFinite(dimensions.areaM2, "areaM2");
  if (dimensions.heightM !== null) {
    requirePositiveFinite(dimensions.heightM, "heightM");
  }
  return {
    lengthM: round(dimensions.lengthM, 3),
    widthM: round(dimensions.widthM, 3),
    heightM: dimensions.heightM === null ? null : round(dimensions.heightM, 3),
    areaM2: round(dimensions.areaM2, 3),
  };
}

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
  const dimensions = calibration.dimensions;
  if (
    typeof referenceLengthM !== "number" ||
    typeof observedLengthM !== "number" ||
    !isRecord(dimensions)
  ) {
    return false;
  }

  try {
    const expected = calculateMeasurementAccuracy(referenceLengthM, observedLengthM);
    const expectedDimensions = normalizeMeasurementDimensions(context.dimensions);
    const expectedAreaM2 = calculateRectangularAreaM2(
      expectedDimensions.lengthM,
      expectedDimensions.widthM,
    );
    return (
      expected.withinTolerance &&
      calibration.referenceLengthM === expected.referenceLengthM &&
      calibration.observedLengthM === expected.observedLengthM &&
      calibration.absoluteErrorM === expected.absoluteErrorM &&
      calibration.relativeErrorPercent === expected.relativeErrorPercent &&
      dimensions.lengthM === expectedDimensions.lengthM &&
      dimensions.widthM === expectedDimensions.widthM &&
      dimensions.heightM === expectedDimensions.heightM &&
      dimensions.areaM2 === expectedDimensions.areaM2 &&
      expectedDimensions.areaM2 === expectedAreaM2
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

