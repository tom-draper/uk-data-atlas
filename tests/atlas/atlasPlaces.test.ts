import { describe, expect, it } from "vitest";
import type { PlaceIndex } from "@uk-data-atlas/catalogue/place-profile";
import {
	atlasPlaces,
	atlasTrail,
	councilPlace,
	searchAtlasPlaces,
	viewForCouncil,
} from "@/lib/atlas/atlasPlaces";

const TRAFFORD = "E08000009";
const flixton = { type: "ward", code: "E05015246" } as const;
const names = (steps: { name: string }[]) => steps.map(({ name }) => name);

describe("atlasTrail", () => {
	it("leads from the UK through the place shown to a ward", () => {
		const steps = atlasTrail(
			"Greater Manchester",
			flixton,
			"Flixton",
			TRAFFORD,
		);
		expect(names(steps)).toEqual([
			"UK",
			"Greater Manchester",
			"Trafford",
			"Flixton",
		]);
		expect(steps[2]!.place).toBe("Trafford");
		expect(steps[3]!.place).toBeUndefined();
	});

	it("names the region holding a council", () => {
		expect(names(atlasTrail("Trafford", null, "", undefined))).toEqual([
			"UK",
			"Greater Manchester",
			"Trafford",
		]);
		expect(names(atlasTrail("Fife", null, "", undefined))[1]).toBe(
			"Scotland",
		);
	});

	it("names a council once when it is the area selected", () => {
		expect(
			names(
				atlasTrail(
					"Trafford",
					{ type: "localAuthority", code: TRAFFORD },
					"Trafford",
					undefined,
				),
			),
		).toEqual(["UK", "Greater Manchester", "Trafford"]);
	});

	it("gives the way to a ward on the map of the whole UK", () => {
		expect(
			names(atlasTrail("United Kingdom", flixton, "Flixton", TRAFFORD)),
		).toEqual(["UK", "Greater Manchester", "Trafford", "Flixton"]);
	});
});

describe("opening a council", () => {
	it("stays on a place close enough to show its wards", () => {
		expect(viewForCouncil(TRAFFORD, "Greater Manchester")).toBe(
			"Greater Manchester",
		);
		expect(viewForCouncil(TRAFFORD, "United Kingdom")).toBe("Trafford");
		expect(viewForCouncil(TRAFFORD, "Leeds")).toBe("Trafford");
	});

	it("finds the place of a council with no place of its own name", () => {
		// Calderdale.
		expect(councilPlace("E08000033")).toBeDefined();
	});
});

describe("searchAtlasPlaces", () => {
	const index = {
		areas: [
			["E05000828", "Flixton", "ward", "Trafford", 2011, 2022],
			["E05015246", "Flixton", "ward", "Trafford", 2023, null],
			["E05000001", "Leeds Road", "ward", "Trafford", 2023, null],
			["E04009495", "Flixton Parish", "parish", "Suffolk", 2019, null],
		],
	} as unknown as PlaceIndex;
	const places = atlasPlaces({ Leeds: 800_000 });

	it("finds wards by name, with the past wards of that name", () => {
		expect(searchAtlasPlaces(places, index, "flix")).toEqual([
			expect.objectContaining({
				detail: "Ward, Trafford",
				ward: {
					code: "E05015246",
					name: "Flixton",
					council: TRAFFORD,
					past: ["E05000828"],
				},
			}),
		]);
	});

	it("puts places before wards matched as well", () => {
		const found = names(searchAtlasPlaces(places, index, "leeds"));
		expect(found[0]).toBe("Leeds");
		expect(found).toContain("Leeds Road");
	});

	it("finds places before the wards have loaded", () => {
		expect(
			names(searchAtlasPlaces(places, undefined, "manchester")),
		).toContain("Greater Manchester");
	});
});
