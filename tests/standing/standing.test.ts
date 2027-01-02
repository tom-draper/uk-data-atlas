import { describe, expect, it } from "vitest";
import {
	PAY_AGE_GROUPS,
	PAY_PERCENTILES,
	payAgeGroup,
	payAt,
	payPlace,
	payPoints,
	TAXPAYER_POINTS,
	taxpayerPlace,
	WEALTH_AGE_GROUPS,
	WEALTH_FLOORS,
	wealthAgeGroup,
	wealthPlace,
	wealthShares,
	WORKERS,
} from "@uk-data-atlas/datasets/standing";

describe("pay", () => {
	it("places a salary among everyone and among people the same age", () => {
		expect(payPlace(80_000, "fullTime")).toEqual({
			from: 80,
			to: 90,
			estimate: 89,
		});
		expect(payPlace(80_000, "fullTime", "40-49").estimate).toBe(84);
	});

	it("puts every published salary at its own percentile, and back", () => {
		for (const workers of WORKERS)
			for (const group of ["all", ...PAY_AGE_GROUPS] as const)
				payPoints(workers, group).forEach((pay, index) => {
					const percentile = PAY_PERCENTILES[index]!;
					const place = payPlace(pay, workers, group);
					expect(place.from).toBe(percentile);
					expect(place.estimate ?? place.from).toBe(percentile);
					expect(payAt(percentile, workers, group)).toBeCloseTo(pay);
				});
	});

	it("makes no estimate past the published ends", () => {
		expect(payPlace(5_000, "fullTime")).toEqual({ from: 0, to: 10 });
		expect(payPlace(1_000_000, "fullTime")).toEqual({ from: 90, to: 100 });
	});
});

describe("taxpayers", () => {
	it("places an income between two percentiles", () => {
		expect(TAXPAYER_POINTS).toHaveLength(99);
		expect(taxpayerPlace(80_000)).toEqual({ from: 93, to: 94 });
		expect(taxpayerPlace(1_000)).toEqual({ from: 0, to: 1 });
		expect(taxpayerPlace(1_000_000)).toEqual({ from: 99, to: 100 });
	});
});

describe("wealth", () => {
	it("has a share for each band, adding up to about 100", () => {
		for (const group of ["all", ...WEALTH_AGE_GROUPS] as const) {
			const shares = wealthShares(group);
			expect(shares).toHaveLength(WEALTH_FLOORS.length);
			const total = shares.reduce((sum, share) => sum + share, 0);
			expect(Math.abs(total - 100)).toBeLessThanOrEqual(3);
		}
	});

	it("places a household only as finely as the bands are published", () => {
		expect(wealthPlace(400_000, "35-44")).toEqual({ from: 58, to: 76 });
		expect(wealthPlace(0, "35-44")).toEqual({ from: 0, to: 10 });
		expect(wealthPlace(2_000_000, "35-44")).toEqual({ from: 94, to: 100 });
	});
});

it("puts an age in the group each source publishes", () => {
	expect([18, 21, 22, 59, 60, 90].map(payAgeGroup)).toEqual([
		"18-21",
		"18-21",
		"22-29",
		"50-59",
		"60+",
		"60+",
	]);
	expect([18, 24, 25, 64, 65].map(wealthAgeGroup)).toEqual([
		"16-24",
		"16-24",
		"25-34",
		"55-64",
		"65+",
	]);
});
