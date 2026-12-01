import { describe, expect, it, vi } from "vitest";
import { BOUNDARY_CATALOG } from "@/lib/data/boundaries/catalog";
import {
	boundaryPropertyRegionsFor,
	EMPTY_BOUNDARY_DATA,
	fetchBoundaryPropertyGroup,
} from "@/lib/data/boundaries/propertyLoader";
import type { BoundaryGeojson } from "@/lib/types";

const boundary = (code: string) =>
	({
		type: "FeatureCollection",
		crs: { type: "name", properties: { name: "CRS84" } },
		features: [
			{
				type: "Feature",
				properties: { CTY25CD: code },
				geometry: null,
			},
		],
	}) as unknown as BoundaryGeojson;

describe("boundary property loader", () => {
	it("provides a null slot for every catalogued boundary vintage", () => {
		for (const [type, years] of Object.entries(EMPTY_BOUNDARY_DATA)) {
			expect(Object.keys(years).map(Number)).toEqual(
				Object.keys(
					BOUNDARY_CATALOG[type as keyof typeof BOUNDARY_CATALOG]
						.propertyVintages,
				).map(Number),
			);
			expect(Object.values(years)).toEqual(
				expect.arrayContaining([null]),
			);
		}
	});

	it("keeps successful vintage loads when another vintage fails", async () => {
		const paths = BOUNDARY_CATALOG.ward.propertyVintages;
		const [successfulYear, failedYear] = Object.keys(paths).map(Number);
		const successfulPath = paths[successfulYear as keyof typeof paths];
		const failedPath = paths[failedYear as keyof typeof paths];
		const fetchProperties = vi.fn((path: string) =>
			path === failedPath
				? Promise.reject(new Error("not found"))
				: Promise.resolve(boundary(path)),
		);
		const error = vi.spyOn(console, "error").mockImplementation(() => {});

		const result = await fetchBoundaryPropertyGroup(
			"ward",
			null,
			fetchProperties,
		);

		expect(fetchProperties).toHaveBeenCalledTimes(
			Object.keys(paths).length,
		);
		expect(result.data[successfulYear]).toEqual(boundary(successfulPath));
		expect(result.data[failedYear]).toBeUndefined();
		expect(result.failures).toEqual([
			`Could not load ward boundaries for ${failedYear}: not found`,
		]);
		error.mockRestore();
	});

	it("reads a location's regions, or whole releases for wide views", () => {
		expect(boundaryPropertyRegionsFor("Greater Manchester")).toEqual([
			"E12000002",
		]);
		expect(boundaryPropertyRegionsFor("Wales")).toEqual(["Wales"]);
		expect(boundaryPropertyRegionsFor("England")).toBeNull();
		expect(boundaryPropertyRegionsFor("United Kingdom")).toBeNull();
		expect(boundaryPropertyRegionsFor(null)).toBeNull();
		expect(boundaryPropertyRegionsFor("Unknown")).toBeNull();
	});

	it("joins a release's regions and unplaced features, numbered afresh", async () => {
		const paths = BOUNDARY_CATALOG.ward.propertyVintages;
		const fetchProperties = vi.fn((path: string) =>
			Promise.resolve({
				...boundary(path),
				features: [
					{ ...boundary(path).features[0]!, id: 1 },
					{ ...boundary(`${path}#2`).features[0]!, id: 2 },
				],
			} as BoundaryGeojson),
		);

		const result = await fetchBoundaryPropertyGroup(
			"ward",
			["E12000002", "Wales"],
			fetchProperties,
		);

		const [year] = Object.keys(paths).map(Number);
		const path = paths[year as keyof typeof paths];
		const regions = path.replace(
			"/data/boundaries/",
			"/data/boundary-regions/",
		);
		expect(
			result.data[year!]!.features.map((feature) => [
				feature.id,
				(feature.properties as unknown as Record<string, unknown>)
					.CTY25CD,
			]),
		).toEqual([
			[1, regions.replace("properties.json", "E12000002.json")],
			[2, `${regions.replace("properties.json", "E12000002.json")}#2`],
			[3, regions.replace("properties.json", "Wales.json")],
			[4, `${regions.replace("properties.json", "Wales.json")}#2`],
			[5, regions.replace("properties.json", "unplaced.json")],
			[6, `${regions.replace("properties.json", "unplaced.json")}#2`],
		]);
		expect(fetchProperties).not.toHaveBeenCalledWith(path);
		expect(result.failures).toEqual([]);
	});

	it("reads the whole release when one of its regions fails", async () => {
		const paths = BOUNDARY_CATALOG.lsoa.propertyVintages;
		const fetchProperties = vi.fn((path: string) =>
			path.endsWith("/unplaced.json")
				? Promise.reject(new Error("not found"))
				: Promise.resolve(boundary(path)),
		);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

		const result = await fetchBoundaryPropertyGroup(
			"lsoa",
			["Wales"],
			fetchProperties,
		);

		for (const [year, path] of Object.entries(paths))
			expect(result.data[Number(year)]).toEqual(boundary(path));
		expect(result.failures).toEqual([]);
		warn.mockRestore();
	});

	it("reads whole releases for a geography not split by region", async () => {
		const fetchProperties = vi.fn((path: string) =>
			Promise.resolve(boundary(path)),
		);

		await fetchBoundaryPropertyGroup(
			"localAuthority",
			["Wales"],
			fetchProperties,
		);

		for (const [path] of fetchProperties.mock.calls)
			expect(path).toMatch(/\/data\/boundaries\/.*\/properties\.json/);
	});
});
