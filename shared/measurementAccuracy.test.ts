import { describe, expect, it } from "vitest";

import {
  calculateMeasurementAccuracy,
  calculateRectangularAreaM2,
  requiresSensorCalibration,
} from "./measurementAccuracy";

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

  it("calculates square metres deterministically", () => {
    expect(calculateRectangularAreaM2(4.125, 3.2)).toBe(13.2);
  });

  it("fails closed for invalid references and dimensions", () => {
    expect(() => calculateMeasurementAccuracy(0, 2)).toThrow(RangeError);
    expect(() => calculateMeasurementAccuracy(2, Number.NaN)).toThrow(RangeError);
    expect(() => calculateRectangularAreaM2(-1, 3)).toThrow(RangeError);
  });
});
