import { describe, expect, it } from "vitest";
import { atlasVizFor, findAtlasMap } from "@/lib/atlas/pages";
import { quickMaps } from "@/lib/atlas/quickMaps";

const viz = (slug: string, period?: number) =>
	atlasVizFor(findAtlasMap(slug)!, period);
const slugs = (location: string, slug: string) =>
	quickMaps(location, viz(slug)).map((map) => map.slug);

describe("quickMaps", () => {
	it("marks the map shown, whatever its period", () => {
		const maps = quickMaps(
			"Greater Manchester",
			viz("general-election", 2019),
		);
		expect(
			maps.filter(({ current }) => current).map(({ slug }) => slug),
		).toEqual(["general-election"]);
		expect(maps[0].slug).toBe("house-price");
	});

	it("puts a map that is not one of the usual ones first", () => {
		const [first, ...rest] = quickMaps("Greater Manchester", viz("waste"));
		expect(first).toMatchObject({
			slug: "waste",
			label: "Household Waste",
			current: true,
		});
		expect(rest.some(({ current }) => current)).toBe(false);
	});

	it("offers only maps with data for the location", () => {
		expect(slugs("Greater Manchester", "income")).toContain("crime");
		expect(slugs("Scotland", "income")).not.toContain("crime");
	});

	it("offers the usual maps beside an uploaded dataset", () => {
		const maps = quickMaps("Greater Manchester", {
			datasetId: "mine",
			datasetType: "custom",
			datasetYear: 2024,
		});
		expect(maps.length).toBeGreaterThan(4);
		expect(maps.some(({ current }) => current)).toBe(false);
	});
});
