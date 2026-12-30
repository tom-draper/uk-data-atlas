import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_OPTIONS } from "@/lib/config/mapOptions";
import { CHART_DATASET_DEFINITIONS } from "@/lib/datasets/generated";
import { aggregateHousePrices } from "@uk-data-atlas/datasets";
import type { HousePriceDataset } from "@uk-data-atlas/datasets";

const definition = CHART_DATASET_DEFINITIONS.find(
	(candidate) => candidate.type === "house-price",
)!;

const dataset: HousePriceDataset = {
	id: "house-price2022",
	type: "house-price",
	year: 2022,
	boundaryYear: 2021,
	boundaryType: "ward",
	data: {
		E1: {
			ladCode: "E1",
			ladName: "Example",
			wardCode: "E1",
			wardName: "Example ward",
			prices: { 2022: 250000 },
			meanPrices: { 2022: 320000 },
		},
	},
};

describe("house price map metric", () => {
	it("uses the selected median or mean price", () => {
		const valueFor = definition.map?.valueFor;
		expect(valueFor?.(dataset, "E1", DEFAULT_MAP_OPTIONS)).toBe(250000);

		expect(
			valueFor?.(dataset, "E1", {
				...DEFAULT_MAP_OPTIONS,
				"house-price": {
					...DEFAULT_MAP_OPTIONS["house-price"],
					measure: "mean",
				},
			}),
		).toBe(320000);
	});

	it("labels the legend in thousands of pounds", () => {
		expect(definition.map!.legend.format(250000, DEFAULT_MAP_OPTIONS)).toBe(
			"£250k",
		);
	});
});

describe("aggregateHousePrices", () => {
	const ward = (prices: number | undefined, mean: number | undefined) =>
		({
			prices: prices === undefined ? {} : { 2022: prices },
			meanPrices: mean === undefined ? {} : { 2022: mean },
		}) as never;

	it("averages the wards priced in 2022", () => {
		expect(
			aggregateHousePrices([
				ward(240000, 290000),
				ward(260000, 310000),
				ward(undefined, undefined),
			]),
		).toEqual({
			averagePrice: 250000,
			averageMeanPrice: 300000,
			wardCount: 2,
		});
	});

	it("weights each ward's mean by its sales when they are held", () => {
		const sold = (mean: number, sales: number) =>
			({
				prices: { 2022: mean },
				meanPrices: { 2022: mean },
				sales: { 2022: sales },
			}) as never;
		expect(
			aggregateHousePrices([sold(200000, 30), sold(400000, 10)])
				.averageMeanPrice,
		).toBe(250000);
	});

	it("reports zero when no ward has a price", () => {
		expect(aggregateHousePrices([])).toEqual({
			averagePrice: 0,
			averageMeanPrice: 0,
			wardCount: 0,
		});
	});
});
