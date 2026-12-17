import { describe, expect, it } from "vitest";

import {
  calculateMeasurementAccuracy,
  calculateRectangularAreaM2,
  isPersistedMeasurementCalibrationValid,
  requiresSensorCalibration,
} from "./measurementAccuracy";

const calibrationContext = {
  sessionId: "11111111-1111-4111-8111-111111111111",
  zoneId: "22222222-2222-4222-8222-222222222222",
  dimensions: {
    lengthM: 10,
    widthM: 5,
    heightM: 3,
    areaM2: 50,
  },
};

function calibration(source: "AR" | "LIDAR", reference = 2, observed = 2.04) {
  return {
    measurementCalibration: {
      source,
      unit: "m",
      sessionId: calibrationContext.sessionId,
      zoneId: calibrationContext.zoneId,
      dimensions: calibrationContext.dimensions,
      ...calculateMeasurementAccuracy(reference, observed),
    },
  };
}

describe("measurement accuracy", () => {
  it("reports zero error for an exact known reference", () => {
    expect(calculateMeasurementAccuracy(2, 2)).toEqual({
      referenceLengthM: 2,
      observedLengthM: 2,
      absoluteErrorM: 0,
      relativeErrorPercent: 0,
      tolerancePercent: 5,
      withinTolerance: true,
    });
  });

  it("accepts a sensor reading inside the five-percent tolerance", () => {
    const result = calculateMeasurementAccuracy(2, 2.04);
    expect(result.absoluteErrorM).toBe(0.04);
    expect(result.relativeErrorPercent).toBe(2);
    expect(result.withinTolerance).toBe(true);
  });

  it("rejects a sensor reading outside the five-percent tolerance", () => {
    const result = calculateMeasurementAccuracy(2, 2.12);
    expect(result.relativeErrorPercent).toBe(6);
    expect(result.withinTolerance).toBe(false);
  });

  it("requires a known reference for depth-sensor sources", () => {
    expect(requiresSensorCalibration("LIDAR")).toBe(true);
    expect(requiresSensorCalibration("AR")).toBe(true);
    expect(requiresSensorCalibration("LASER")).toBe(false);
    expect(requiresSensorCalibration("TAPE")).toBe(false);
    expect(requiresSensorCalibration("PLAN")).toBe(false);
  });

  it("accepts a recomputed persisted sensor calibration bound to its capture scope", () => {
    expect(
      isPersistedMeasurementCalibrationValid(
        "AR",
        calibration("AR"),
        calibrationContext,
      ),
    ).toBe(true);
  });

  it("rejects missing, source-mismatched or relaxed persisted calibration", () => {
    expect(
      isPersistedMeasurementCalibrationValid("LIDAR", {}, calibrationContext),
    ).toBe(false);
    expect(
      isPersistedMeasurementCalibrationValid(
        "LIDAR",
        calibration("AR"),
        calibrationContext,
      ),
    ).toBe(false);
    expect(
      isPersistedMeasurementCalibrationValid(
        "AR",
        {
          measurementCalibration: {
            source: "AR",
            unit: "m",
            sessionId: calibrationContext.sessionId,
            zoneId: calibrationContext.zoneId,
            dimensions: calibrationContext.dimensions,
            ...calculateMeasurementAccuracy(2, 2.12, 100),
          },
        },
        calibrationContext,
      ),
    ).toBe(false);
  });

  it("rejects tampered persisted calibration arithmetic", () => {
    expect(
      isPersistedMeasurementCalibrationValid(
        "AR",
        {
          measurementCalibration: {
            source: "AR",
            unit: "m",
            sessionId: calibrationContext.sessionId,
            zoneId: calibrationContext.zoneId,
            dimensions: calibrationContext.dimensions,
            ...calculateMeasurementAccuracy(2, 2.04),
            relativeErrorPercent: 0,
          },
        },
        calibrationContext,
      ),
    ).toBe(false);
  });

  it("rejects a valid calibration copied to another session or zone", () => {
    const receipt = calibration("AR");
    expect(
      isPersistedMeasurementCalibrationValid("AR", receipt, {
        ...calibrationContext,
        sessionId: "33333333-3333-4333-8333-333333333333",
      }),
    ).toBe(false);
    expect(
      isPersistedMeasurementCalibrationValid("AR", receipt, {
        ...calibrationContext,
        zoneId: "44444444-4444-4444-8444-444444444444",
      }),
    ).toBe(false);
  });

  it("rejects a calibration after any persisted dimension changes", () => {
    const receipt = calibration("AR");
    expect(
      isPersistedMeasurementCalibrationValid("AR", receipt, {
        ...calibrationContext,
        dimensions: { ...calibrationContext.dimensions, lengthM: 11, areaM2: 55 },
      }),
    ).toBe(false);
    expect(
      isPersistedMeasurementCalibrationValid("AR", receipt, {
        ...calibrationContext,
        dimensions: { ...calibrationContext.dimensions, heightM: 4 },
      }),
    ).toBe(false);
  });

  it("accepts an allowlisted non-sensor source without calibration", () => {
    expect(isPersistedMeasurementCalibrationValid("TAPE", null)).toBe(true);
    expect(isPersistedMeasurementCalibrationValid("UNKNOWN", null)).toBe(false);
  });

  it("calculates square metres deterministically", () => {
    expect(calculateRectangularAreaM2(4.125, 3.2)).toBe(13.2);
  });

  it("fails closed for invalid references and dimensions", () => {
    expect(() => calculateMeasurementAccuracy(0, 2)).toThrow(RangeError);
    expect(() => calculateMeasurementAccuracy(2, Number.NaN)).toThrow(RangeError);
    expect(() => calculateRectangularAreaM2(-1, 3)).toThrow(RangeError);
  });
});

