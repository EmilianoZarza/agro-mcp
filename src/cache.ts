interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class TtlCache<T = unknown> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly defaultTtlMs: number;
  private readonly now: () => number;

  constructor(defaultTtlMs = 5 * 60 * 1000, now: () => number = () => Date.now()) {
    if (!Number.isFinite(defaultTtlMs) || defaultTtlMs <= 0) {
      throw new RangeError("defaultTtlMs must be a positive finite number");
    }
    this.defaultTtlMs = defaultTtlMs;
    this.now = now;
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      return undefined;
    }

    if (this.now() >= entry.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    return entry.value;
  }

  set(key: string, value: T, ttlMs?: number): void {
    const effectiveTtl = ttlMs ?? this.defaultTtlMs;
    if (!Number.isFinite(effectiveTtl) || effectiveTtl <= 0) {
      this.store.delete(key);
      return;
    }

    this.store.set(key, {
      value,
      expiresAt: this.now() + effectiveTtl,
    });
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  prune(): number {
    const currentTime = this.now();
    let removed = 0;

    for (const [key, entry] of this.store.entries()) {
      if (currentTime >= entry.expiresAt) {
        this.store.delete(key);
        removed += 1;
      }
    }

    return removed;
  }

  get size(): number {
    this.prune();
    return this.store.size;
  }

  async getOrSet(key: string, factory: () => Promise<T>, ttlMs?: number): Promise<T> {
    const cached = this.get(key);
    if (cached !== undefined) {
      return cached;
    }

    const freshValue = await factory();
    this.set(key, freshValue, ttlMs);
    return freshValue;
  }
}
