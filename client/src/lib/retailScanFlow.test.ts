import { describe, expect, it } from "vitest";
import {
  MAX_PENDING_POS_SCANS,
  completePOSScan,
  enqueuePOSScan,
  suppressRepeatedCameraFrame,
  type QueuedPOSScan,
} from "./retailScanFlow";

const scan = (id: number, code = "6281234567890"): QueuedPOSScan => ({
  id, code, source: "KEYBOARD_WEDGE_SCANNER",
});

describe("retail POS physical scan queue", () => {
  it("retains fast repeated physical scans of the same product as distinct events", () => {
    const queue = enqueuePOSScan(enqueuePOSScan([], scan(1)), scan(2));
    expect(queue).toEqual([scan(1), scan(2)]);
    expect(completePOSScan(queue, 1)).toEqual([scan(2)]);
    expect(completePOSScan(completePOSScan(queue, 1), 2)).toEqual([]);
  });

  it("does not consume a scan when an unrelated or stale result arrives", () => {
    const queue = [scan(1), scan(2, "123")];
    expect(completePOSScan(queue, 2)).toEqual(queue);
    expect(completePOSScan(queue, 5)).toEqual(queue);
  });

  it("keeps different product scans in acquisition order", () => {
    const queue = enqueuePOSScan(enqueuePOSScan([], scan(8, "A")), scan(9, "B"));
    expect(queue.map(item => item.code)).toEqual(["A", "B"]);
  });

  it("bounds the queue instead of accepting unlimited pending scans", () => {
    const full = Array.from({ length: MAX_PENDING_POS_SCANS }, (_, index) => scan(index + 1));
    expect(enqueuePOSScan(full, scan(999))).toHaveLength(MAX_PENDING_POS_SCANS);
  });

  it("debounces identical camera frames but not genuine rapid USB or manual scans", () => {
    const previous = { code: "6281234567890", at: 10_000 };
    expect(suppressRepeatedCameraFrame(previous.code, "MOBILE_CAMERA", previous, 10_100)).toBe(true);
    expect(suppressRepeatedCameraFrame(previous.code, "KEYBOARD_WEDGE_SCANNER", previous, 10_100)).toBe(false);
    expect(suppressRepeatedCameraFrame(previous.code, "MANUAL", previous, 10_100)).toBe(false);
    expect(suppressRepeatedCameraFrame("another", "MOBILE_CAMERA", previous, 10_100)).toBe(false);
    expect(suppressRepeatedCameraFrame(previous.code, "MOBILE_CAMERA", previous, 11_500)).toBe(false);
  });
});
