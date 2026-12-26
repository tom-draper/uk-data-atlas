import { describe, expect, it, vi } from "vitest";
import { BOUNDARY_CATALOG } from "@/lib/data/boundaries/catalog";
import {
	boundaryPropertyRegionsFor,
	EMPTY_BOUNDARY_DATA,
	fetchBoundaryPropertyGroup,
} from "@/lib/data/boundaries/propertyLoader";
import { decodePropertyPart } from "@/lib/data/boundaries/boundaries";
import type { BoundaryGeojson } from "@/lib/types";
import { boundaryPropertyRelease } from "@uk-data-atlas/datasets";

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

const releasesOf = (type: "ward" | "lsoa") =>
	Object.values(BOUNDARY_CATALOG[type].propertyVintages).map(
		boundaryPropertyRelease,
	);
const missing = () => Promise.reject(new Error("not found"));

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
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

		const result = await fetchBoundaryPropertyGroup(
			"ward",
			null,
			fetchProperties,
			missing,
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
		warn.mockRestore();
	});

	it("reads a location's regions, or every region for wide views", () => {
		expect(boundaryPropertyRegionsFor("Greater Manchester")).toEqual([
			"E12000002",
		]);
		expect(boundaryPropertyRegionsFor("Wales")).toEqual(["Wales"]);
		expect(boundaryPropertyRegionsFor("England")).toBeNull();
		expect(boundaryPropertyRegionsFor("United Kingdom")).toBeNull();
		expect(boundaryPropertyRegionsFor(null)).toBeNull();
		expect(boundaryPropertyRegionsFor("Unknown")).toBeNull();
	});

	it("joins each release's regions and unplaced features, numbered afresh", async () => {
		const releases = releasesOf("ward");
		const fetchProperties = vi.fn(missing);
		const fetchPart = vi.fn((path: string) =>
			Promise.resolve(
				decodePropertyPart({
					releases: Object.fromEntries(
						releases.map((release) => [
							release,
							{
								fields: ["code"],
								values: [
									[`${path}#${release}`, `${path}#second`],
								],
							},
						]),
					),
				}),
			),
		);

		const result = await fetchBoundaryPropertyGroup(
			"ward",
			["E12000002", "Wales"],
			fetchProperties,
			fetchPart,
		);

		const root = "/data/boundary-regions/ward";
		expect(fetchPart.mock.calls.map(([path]) => path)).toEqual([
			`${root}/E12000002.json`,
			`${root}/Wales.json`,
			`${root}/unplaced.json`,
		]);
		const [year] = Object.keys(result.data).map(Number);
		expect(
			result.data[year!]!.features.map((feature) => [
				feature.id,
				(feature.properties as unknown as Record<string, unknown>).code,
			]),
		).toEqual(
			["E12000002", "Wales", "unplaced"].flatMap((region, index) => [
				[index * 2 + 1, `${root}/${region}.json#${releases[0]}`],
				[index * 2 + 2, `${root}/${region}.json#second`],
			]),
		);
		expect(fetchProperties).not.toHaveBeenCalled();
		expect(result.failures).toEqual([]);
	});

	it("reads one file of every release for the whole UK", async () => {
		const part = Object.fromEntries(
			releasesOf("lsoa").map((release) => [release, boundary(release)]),
		);
		const fetchPart = vi.fn((_path: string) => Promise.resolve(part));

		const result = await fetchBoundaryPropertyGroup(
			"lsoa",
			null,
			vi.fn(missing),
			fetchPart,
		);

		expect(fetchPart.mock.calls).toEqual([
			["/data/boundary-regions/lsoa/all.json"],
		]);
		for (const [year, path] of Object.entries(
			BOUNDARY_CATALOG.lsoa.propertyVintages,
		))
			expect(result.data[Number(year)]).toBe(
				part[boundaryPropertyRelease(path)],
			);
	});

	it.each([
		[
			"a file fails",
			(path: string) =>
				path.endsWith("/unplaced.json")
					? missing()
					: Promise.resolve({}),
		],
		["a file lacks a release", () => Promise.resolve({})],
	])("reads each release whole when %s", async (_case, fetchPart) => {
		const fetchProperties = vi.fn((path: string) =>
			Promise.resolve(boundary(path)),
		);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

		const result = await fetchBoundaryPropertyGroup(
			"lsoa",
			["Wales"],
			fetchProperties,
			fetchPart,
		);

		for (const [year, path] of Object.entries(
			BOUNDARY_CATALOG.lsoa.propertyVintages,
		))
			expect(result.data[Number(year)]).toEqual(boundary(path));
		expect(result.failures).toEqual([]);
		warn.mockRestore();
	});

	it("rejects a part file with no releases", () => {
		expect(() => decodePropertyPart({ features: [] })).toThrow(
			"contains no releases",
		);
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
