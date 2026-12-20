import { describe, expect, it, vi } from "vitest";
import { TtlCache } from "../src/cache.js";

describe("TtlCache", () => {
  it("stores and retrieves values before expiration", () => {
    let now = 1_000;
    const cache = new TtlCache<string>(5_000, () => now);

    cache.set("k1", "valor");
    expect(cache.get("k1")).toBe("valor");
    expect(cache.has("k1")).toBe(true);
    expect(cache.size).toBe(1);
  });

  it("expires entries safely and removes them on access", () => {
    let now = 1_000;
    const cache = new TtlCache<string>(5_000, () => now);

    cache.set("k1", "valor");
    now = 5_999;
    expect(cache.get("k1")).toBe("valor");

    now = 6_000;
    expect(cache.get("k1")).toBeUndefined();
    expect(cache.has("k1")).toBe(false);
    expect(cache.size).toBe(0);
  });

  it("supports custom per-key TTL and prunes expired entries", () => {
    let now = 0;
    const cache = new TtlCache<number>(10_000, () => now);

    cache.set("short", 1, 2_000);
    cache.set("long", 2, 10_000);

    now = 3_000;
    expect(cache.prune()).toBe(1);
    expect(cache.get("short")).toBeUndefined();
    expect(cache.get("long")).toBe(2);
  });

  it("ignores non-positive TTL and clears existing key", () => {
    const cache = new TtlCache<string>(5_000);
    cache.set("k1", "initial");
    cache.set("k1", "replaced", 0);
    expect(cache.get("k1")).toBeUndefined();

    cache.set("k2", "negative", -100);
    expect(cache.get("k2")).toBeUndefined();
  });

  it("throws RangeError if defaultTtlMs is not positive", () => {
    expect(() => new TtlCache(0)).toThrow(RangeError);
    expect(() => new TtlCache(-10)).toThrow(RangeError);
  });

  it("getOrSet caches resolved values and does not cache rejections", async () => {
    const cache = new TtlCache<string>(5_000);
    const factoryOk = vi.fn(async () => "ok");

    expect(await cache.getOrSet("ok-key", factoryOk)).toBe("ok");
    expect(await cache.getOrSet("ok-key", factoryOk)).toBe("ok");
    expect(factoryOk).toHaveBeenCalledTimes(1);

    const factoryFail = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce("recovered");

    await expect(cache.getOrSet("fail-key", factoryFail)).rejects.toThrow("boom");
    expect(await cache.getOrSet("fail-key", factoryFail)).toBe("recovered");
    expect(factoryFail).toHaveBeenCalledTimes(2);
  });
});
