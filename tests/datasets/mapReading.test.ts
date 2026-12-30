import { describe, expect, it } from "vitest";
import { DEFAULT_MAP_OPTIONS } from "@/lib/config/mapOptions";
import { mapReading, mapTitle } from "@/lib/datasets/mapReading";
import type { Dataset } from "@/lib/types";
import type { MapOptions } from "@/lib/types/mapOptions";

const dataset = (fields: object) => fields as unknown as Dataset;
const options = (type: keyof MapOptions, chosen: object = {}) =>
	({
		...DEFAULT_MAP_OPTIONS,
		[type]: { ...DEFAULT_MAP_OPTIONS[type], ...chosen },
	}) as MapOptions;

const housePrice = dataset({
	type: "house-price",
	year: 2023,
	data: { E1: { prices: { 2023: 330000 }, meanPrices: { 2023: 351234 } } },
});
const election = dataset({
	type: "general-election",
	year: 2024,
	data: {
		E1: {
			partyVotes: { LAB: 60, CON: 30, GREEN: 10 },
			turnoutPercent: 61.4,
		},
	},
});
const population = dataset({
	type: "population",
	year: 2024,
	data: { E1: { males: { 30: 110 }, females: { 30: 90 } } },
});

describe("mapReading", () => {
	it("writes a declared figure in full, with the measure it is", () => {
		expect(
			mapReading(housePrice, "E1", options("house-price"), undefined),
		).toEqual({ value: 330000, text: "£330,000", label: "Median" });
	});

	it("says an area has no data rather than leaving it out", () => {
		expect(
			mapReading(housePrice, "E2", options("house-price"), undefined),
		).toMatchObject({ value: null, text: null });
	});

	it("names the winning party, and the next when it is hidden", () => {
		const majority = options("general-election");
		expect(mapReading(election, "E1", majority, undefined)).toMatchObject({
			text: "Labour",
			label: "60.0% of votes",
		});
		expect(
			mapReading(
				election,
				"E1",
				options("general-election", { excluded: ["LAB"] }),
				undefined,
			),
		).toMatchObject({ text: "Conservative", label: "30.0% of votes" });
	});

	it("reads one party's share, and turnout, when those are mapped", () => {
		expect(
			mapReading(
				election,
				"E1",
				options("general-election", {
					mode: "percentage",
					selected: "GREEN",
				}),
				undefined,
			),
		).toMatchObject({ value: 10, text: "10.0%" });
		expect(
			mapReading(
				election,
				"E1",
				options("general-election", { metric: "turnout" }),
				undefined,
			),
		).toEqual({ value: 61.4, text: "61.4%", label: "Turnout" });
	});

	it("reads the view of the population that is mapped", () => {
		const read = (view: string) =>
			mapReading(population, "E1", options("population"), view, () => 4);
		expect(read("density")).toMatchObject({ value: 50 });
		expect(read("gender")?.text).toBe("22.2% more males");
	});

	it("reads the side a place took in the referendum", () => {
		const brexit = dataset({
			type: "brexit",
			year: 2016,
			data: { E1: { pctLeave: 43.2 } },
		});
		expect(
			mapReading(brexit, "E1", DEFAULT_MAP_OPTIONS, undefined),
		).toMatchObject({ value: 43.2, text: "56.8% Remain" });
	});

	it("has nothing to read on a map of points", () => {
		const points = dataset({ type: "custom", kind: "points", year: 2024 });
		expect(
			mapReading(points, "E1", DEFAULT_MAP_OPTIONS, undefined),
		).toBeNull();
	});
});

describe("mapTitle", () => {
	it("names the dataset and its period", () => {
		expect(mapTitle(housePrice, undefined)).toEqual({
			name: "House Prices",
			period: "2023",
		});
	});

	it("names the view on the map", () => {
		expect(mapTitle(population, "density").name).toMatch(/density/i);
	});
});
