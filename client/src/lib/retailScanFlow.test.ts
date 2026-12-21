import { describe, expect, it } from "vitest";
import {
  MAX_PENDING_POS_SCANS,
  addPOSUnit,
  completePOSScan,
  enqueuePOSScan,
  suppressRepeatedCameraFrame,
  type POSCartState,
  type QueuedPOSScan,
} from "./retailScanFlow";

const scan = (id: number, code = "6281234567890"): QueuedPOSScan => ({
  id, code, source: "KEYBOARD_WEDGE_SCANNER",
});

describe("retail POS stock ceiling", () => {
  const empty: POSCartState = { cart: [], sourceKind: "MOBILE_CAMERA", notice: "" };
  const item = {
    sector: "grocery" as const, id: 42, name: "حليب", sku_ref: "MILK",
    barcode: "6281234567890", quantityAvailable: 1, sellPrice: 5, vatRate: 0,
  };

  it("rejects a second scan at stock one without a false success, mutation or source change", () => {
    const first = addPOSUnit(empty, item, "KEYBOARD_WEDGE_SCANNER");
    expect(first.notice).toContain("أضيف");
    const second = addPOSUnit(first, item, "MANUAL");
    expect(second.cart).toBe(first.cart);
    expect(second.cart[0].quantity).toBe(1);
    expect(second.sourceKind).toBe("KEYBOARD_WEDGE_SCANNER");
    expect(second.notice).toContain("بلغت الحد المتاح في المخزون (1)");
    expect(second.notice).not.toContain("أضيف");
    expect(empty.cart).toEqual([]);
  });

  it("counts repeated physical scans up to the available stock and blocks + at the same limit", () => {
    const product = { ...item, quantityAvailable: 2 };
    const repeated = [scan(1), scan(2), scan(3)].reduce(
      (state, attempt) => addPOSUnit(state, product, attempt.source), empty,
    );
    expect(repeated.cart).toEqual([{ ...product, quantity: 2 }]);
    expect(repeated.notice).toContain("لم تُضف");
    const button = addPOSUnit(repeated, { ...product, quantityAvailable: 5 });
    expect(button.cart[0].quantity).toBe(2);
    expect(button.notice).toContain("لم تُضف");
  });

  it("refreshes the ceiling on a new reading without silently reducing an existing cart", () => {
    const two = { ...item, quantityAvailable: 2 };
    const first = addPOSUnit(empty, two, "MANUAL");
    const second = addPOSUnit(first, two);
    const reduced = addPOSUnit(second, item, "MANUAL");
    expect(reduced.cart[0]).toMatchObject({ quantity: 2, quantityAvailable: 1 });
    expect(reduced.notice).not.toContain("أضيف");
    expect(second.cart[0].quantityAvailable).toBe(2);
    const replenished = addPOSUnit(reduced, { ...item, quantityAvailable: 3 }, "MANUAL");
    expect(replenished.cart[0]).toMatchObject({ quantity: 3, quantityAvailable: 3 });
    expect(replenished.notice).toContain("أضيف");
  });

  it.each([0, -1, 0.5, NaN, Infinity])("does not add a unit with unusable stock %s", quantityAvailable => {
    const blocked = addPOSUnit(empty, { ...item, quantityAvailable }, "MANUAL");
    expect(blocked.cart).toHaveLength(0);
    expect(blocked.notice).toContain("غير متاح");
  });

  it("distinguishes equal numeric IDs in separate stock sectors", () => {
    const first = addPOSUnit(empty, item, "MANUAL");
    const next = addPOSUnit(first, { ...item, sector: "inventory" }, "MANUAL");
    expect(next.cart.map(line => line.sector)).toEqual(["grocery", "inventory"]);
  });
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
