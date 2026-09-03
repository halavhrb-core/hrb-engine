import { describe, expect, it } from "vitest";
import {
  emergencySaleQueueKey,
  enqueueEmergencySale,
  queuedSaleForRetry,
  readEmergencySaleQueue,
  replaceEmergencySaleQueue,
  type QueuedEmergencySale,
} from "./emergencySaleQueue";

class MemoryStorage {
  private entries = new Map<string, string>();
  getItem(key: string) { return this.entries.get(key) ?? null; }
  setItem(key: string, value: string) { this.entries.set(key, value); }
  removeItem(key: string) { this.entries.delete(key); }
}

function sample(overrides: Partial<QueuedEmergencySale> = {}): QueuedEmergencySale {
  return {
    version: 1,
    saleRef: "pocket-test-0001",
    tenantId: "tenant-a",
    userId: 101,
    branchId: 11,
    warehouseId: 21,
    cashDrawerRef: "DRAWER-A",
    sourceKind: "KEYBOARD_WEDGE_SCANNER",
    paymentMethod: "CASH",
    lines: [{ sector: "grocery", itemId: 501, quantity: 2 }],
    occurredAt: "2026-09-03T12:00:00.000Z",
    queuedAt: "2026-09-03T12:01:00.000Z",
    attemptCount: 0,
    ...overrides,
  };
}

describe("emergency POS local queue", () => {
  it("isolates a queue by tenant, operator, branch and cash drawer", () => {
    const base = sample();
    expect(emergencySaleQueueKey(base)).not.toBe(emergencySaleQueueKey(sample({ tenantId: "tenant-b" })));
    expect(emergencySaleQueueKey(base)).not.toBe(emergencySaleQueueKey(sample({ userId: 102 })));
    expect(emergencySaleQueueKey(base)).not.toBe(emergencySaleQueueKey(sample({ branchId: 12 })));
    expect(emergencySaleQueueKey(base)).not.toBe(emergencySaleQueueKey(sample({ cashDrawerRef: "DRAWER-B" })));
  });

  it("deduplicates a queued sale by the same server idempotency reference", () => {
    const storage = new MemoryStorage();
    const first = sample();
    enqueueEmergencySale(storage, first);
    const queued = enqueueEmergencySale(storage, first);
    expect(queued).toHaveLength(1);
    expect(readEmergencySaleQueue(storage, emergencySaleQueueKey(first))[0]?.saleRef).toBe(first.saleRef);
  });

  it("keeps a bounded error and increments only the failed retry", () => {
    const failed = queuedSaleForRetry(sample(), "NETWORK_UNAVAILABLE_".repeat(20));
    expect(failed.attemptCount).toBe(1);
    expect(failed.lastError?.length).toBeLessThanOrEqual(180);
  });

  it("removes local pending data only when no queued sale remains", () => {
    const storage = new MemoryStorage();
    const sale = sample();
    const key = emergencySaleQueueKey(sale);
    enqueueEmergencySale(storage, sale);
    replaceEmergencySaleQueue(storage, key, []);
    expect(readEmergencySaleQueue(storage, key)).toEqual([]);
  });
});
