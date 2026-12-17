export interface CacheHit<T> {
  value: T;
  state: "fresh" | "stale";
  ageMs: number;
}

interface Slot<T> {
  value: T;
  storedAt: number;
  freshUntil: number;
  staleUntil: number;
}

/**
 * Process-local LRU with stale-while-revalidate.
 * A fresh hit is memory only. A stale hit returns immediately and tells the
 * caller to refresh in the background. Expired entries are misses.
 */
export class VaultLruCache {
  private readonly slots = new Map<string, Slot<unknown>>();

  constructor(private readonly capacity = 32) {}

  get<T>(key: string, now = Date.now()): CacheHit<T> | null {
    const slot = this.slots.get(key) as Slot<T> | undefined;
    if (!slot) return null;
    this.slots.delete(key);
    if (now > slot.staleUntil) return null;
    this.slots.set(key, slot);
    this.evict();
    return {
      value: slot.value,
      state: now <= slot.freshUntil ? "fresh" : "stale",
      ageMs: Math.max(0, now - slot.storedAt),
    };
  }

  set<T>(key: string, value: T, now = Date.now(), freshMs = 30_000, staleMs = 120_000): void {
    this.slots.delete(key);
    this.slots.set(key, {
      value,
      storedAt: now,
      freshUntil: now + freshMs,
      staleUntil: now + freshMs + staleMs,
    });
    this.evict();
  }

  clear(): void {
    this.slots.clear();
  }

  private evict(): void {
    while (this.slots.size > this.capacity) {
      const oldest = this.slots.keys().next().value;
      if (oldest === undefined) return;
      this.slots.delete(oldest);
    }
  }
}
