import { describe, expect, it } from "vitest";
import { WeightedCache } from "../src/weightedCache";

describe("WeightedCache", () => {
	it("forgets the least recently used values once they weigh too much", () => {
		const cache = new WeightedCache<string, string>(10);
		cache.set("a", "A", 4);
		cache.set("b", "B", 4);
		expect(cache.get("a")).toBe("A");
		cache.set("c", "C", 4);
		expect([...cache.keys()]).toEqual(["a", "c"]);
		expect(cache.get("b")).toBeUndefined();
		expect(cache.weight).toBe(8);
	});

	it("forgets as many values as a heavy one needs", () => {
		const cache = new WeightedCache<string, string>(10);
		for (const key of ["a", "b", "c", "d"]) cache.set(key, key, 2);
		cache.set("heavy", "heavy", 7);
		expect([...cache.keys()]).toEqual(["d", "heavy"]);
	});

	it("keeps the newest value alone when it is over the limit", () => {
		const cache = new WeightedCache<string, string>(10);
		cache.set("a", "A", 4);
		cache.set("vast", "V", 50);
		expect([...cache.keys()]).toEqual(["vast"]);
		cache.set("b", "B", 4);
		expect([...cache.keys()]).toEqual(["b"]);
		expect(cache.weight).toBe(4);
	});

	it("weighs a replaced or deleted value once", () => {
		const cache = new WeightedCache<string, string>(10);
		cache.set("a", "A", 4);
		cache.set("a", "A2", 6);
		expect(cache.get("a")).toBe("A2");
		expect(cache.weight).toBe(6);
		cache.delete("a");
		cache.delete("a");
		expect(cache.weight).toBe(0);
		expect(cache.size).toBe(0);
	});
});
