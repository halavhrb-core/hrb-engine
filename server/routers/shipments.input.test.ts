import { describe, expect, it } from "vitest";
import { shipmentListInputSchema } from "./shipment-input";

describe("shipmentListInputSchema", () => {
  it("uses a bounded default", () => {
    expect(shipmentListInputSchema.parse(undefined)).toBeUndefined();
    expect(shipmentListInputSchema.parse({})).toEqual({ limit: 50 });
  });

  it("accepts supported statuses", () => {
    expect(shipmentListInputSchema.parse({ status: "in_transit", limit: 100 })).toEqual({
      status: "in_transit",
      limit: 100,
    });
  });

  it.each([0, -1, 101, 1.5])("rejects an unsafe result limit: %s", limit => {
    expect(() => shipmentListInputSchema.parse({ limit })).toThrow();
  });

  it("rejects unknown statuses", () => {
    expect(() => shipmentListInputSchema.parse({ status: "all_records" })).toThrow();
  });
});
