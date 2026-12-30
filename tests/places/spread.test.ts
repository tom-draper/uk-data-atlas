import { describe, expect, it } from "vitest";
import { spreadOf, spreadPosition } from "@/lib/places/spread";

describe("spreadOf", () => {
	it("runs from the lowest value to the highest", () => {
		const spread = spreadOf([30, 10, 20]);
		expect(spread).toMatchObject({ low: 10, high: 30, capped: false });
		expect(spread.shades.flat().sort((a, b) => a - b)).toEqual([
			0, 50, 100,
		]);
		expect(spreadPosition(spread, 15)).toBe(0.25);
	});

	it("draws a crowded position darker than a lone one", () => {
		const { shades } = spreadOf([0, ...Array(20).fill(5), 10]);
		expect(shades).toEqual([[0, 100], [], [50]]);
	});

	it("ends the scale early when a few areas are far above the rest", () => {
		const values = Array.from({ length: 200 }, (_, i) => i);
		const spread = spreadOf([...values, 5000]);
		expect(spread).toMatchObject({ low: 0, high: 198, capped: true });
		expect(spreadPosition(spread, 5000)).toBe(1);
	});

	it("puts areas that all share a value in the middle", () => {
		const spread = spreadOf([4, 4]);
		expect(spread.shades.flat()).toEqual([50]);
		expect(spreadPosition(spread, 4)).toBe(0.5);
	});
});
