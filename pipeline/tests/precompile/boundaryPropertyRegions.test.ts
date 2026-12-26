import { describe, expect, it } from "vitest";
import {
	boundaryPropertyPartPath,
	boundaryPropertyRelease,
	decodeBoundaryProperties,
	encodeBoundaryProperties,
} from "@uk-data-atlas/datasets";
import {
	ladForFeature,
	servedProperties,
	splitPropertiesByRegion,
} from "../../src/precompile/boundaryPropertyRegions.ts";

describe("boundary property regions", () => {
	it("serves one file per region, keyed inside by release", () => {
		expect(boundaryPropertyPartPath("ward", "Northern Ireland")).toBe(
			"/data/boundary-regions/ward/Northern Ireland.json",
		);
		expect(
			boundaryPropertyRelease(
				"https://cdn.example/data/boundaries/lsoa/2021/properties.json?v=abc",
			),
		).toBe("2021");
		expect(() => boundaryPropertyRelease("/data/other.json")).toThrow(
			"not a boundary properties path",
		);
	});

	it("restores features from columns, leaving out what they lacked", () => {
		const features = [
			{ code: "a", name: "A", areaSqKm: 0 },
			{ code: "b", parent: "P" },
		];
		const columns = encodeBoundaryProperties(features);
		expect(columns.fields).toEqual(["code", "name", "areaSqKm", "parent"]);
		expect(
			decodeBoundaryProperties(JSON.parse(JSON.stringify(columns))),
		).toEqual(features);
		expect(decodeBoundaryProperties(encodeBoundaryProperties([]))).toEqual(
			[],
		);
	});

	it("places a ward by its own parent code before the ward lookup", () => {
		const relations = { wardToLad: { E05000001: "E06000002" } };
		expect(
			ladForFeature(
				"ward",
				{ WD24CD: "E05000001", LAD24CD: "E06000001" },
				relations,
			),
		).toBe("E06000001");
		expect(ladForFeature("ward", { WD24CD: "E05000001" }, relations)).toBe(
			"E06000002",
		);
		expect(ladForFeature("ward", { WD24CD: "E05999999" }, relations)).toBe(
			undefined,
		);
	});

	it("places an LSOA only through the year's lookup", () => {
		const lsoaToLad = { E01000001: "E09000001" };
		expect(
			ladForFeature("lsoa", { LSOA21CD: "E01000001" }, { lsoaToLad }),
		).toBe("E09000001");
		expect(ladForFeature("lsoa", { LSOA21CD: "E01000001" }, {})).toBe(
			undefined,
		);
	});

	it("serves an LSOA without its extent, and its area only when newest", () => {
		const lsoa = { LSOA21CD: "E01", areaSqKm: 1.5, bbox: [0, 1, 2, 3] };
		expect(servedProperties("lsoa", true, [lsoa])).toEqual([
			{ LSOA21CD: "E01", areaSqKm: 1.5 },
		]);
		expect(servedProperties("lsoa", false, [lsoa])).toEqual([
			{ LSOA21CD: "E01" },
		]);
		const ward = { WD24CD: "E05", areaSqKm: 1.5 };
		expect(servedProperties("ward", false, [ward])).toEqual([ward]);
	});

	it("splits every feature into exactly one region, in file order", () => {
		const features = [
			{ code: "a", region: "E12000002" },
			{ code: "b", region: "Wales" },
			{ code: "c", region: null },
			{ code: "d", region: "E12000002" },
			{ code: "e", region: "not a region" },
		];
		const regions = splitPropertiesByRegion(
			features,
			(feature) => feature.region as string | null,
		);

		expect(regions.size).toBe(13);
		expect(regions.get("E12000002")).toEqual([features[0], features[3]]);
		expect(regions.get("Wales")).toEqual([features[1]]);
		expect(regions.get("unplaced")).toEqual([features[2], features[4]]);
		expect(regions.get("Scotland")).toEqual([]);
	});
});
