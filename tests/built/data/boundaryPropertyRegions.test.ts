import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import {
	BOUNDARY_PROPERTY_ALL,
	BOUNDARY_PROPERTY_REGION_TYPES,
	BOUNDARY_PROPERTY_UNPLACED,
	boundaryPropertyPartPath,
	boundaryPropertyRelease,
	decodeBoundaryProperties,
	getProp,
	REGION_CHUNK_KEYS,
	type BoundaryPropertyPart,
	type BoundaryPropertyPartFile,
	type BoundaryPropertyRegionType,
} from "@uk-data-atlas/datasets";
import {
	lsoaLadMappingsFile,
	parseBoundaryWardToLad,
} from "@uk-data-atlas/geography";
import { BOUNDARY_CATALOG } from "@/lib/data/boundaries/catalog";
import { filterFeatures } from "@/lib/data/boundaries/filter";
import { boundaryPropertyRegionsFor } from "@/lib/data/boundaries/propertyLoader";
import { SCALE_TARGETS } from "@/lib/conversion/types";
import type { BoundaryGeojson } from "@/lib/types";
import { readAtlasLookup } from "@/scripts/atlas-lookups";

const root = process.cwd();
const readJson = <T>(path: string) =>
	JSON.parse(readFileSync(join(root, "public", path), "utf8")) as T;
const readPart = (
	type: BoundaryPropertyRegionType,
	part: BoundaryPropertyPart,
	release: string,
) =>
	decodeBoundaryProperties(
		readJson<BoundaryPropertyPartFile>(boundaryPropertyPartPath(type, part))
			.releases[release]!,
	);
const collection = (features: Record<string, unknown>[]) =>
	({
		type: "FeatureCollection",
		features: features.map((properties, index) => ({
			type: "Feature",
			id: index + 1,
			geometry: null,
			properties,
		})),
	}) as unknown as BoundaryGeojson;

const wardToLad = parseBoundaryWardToLad(
	JSON.parse(readAtlasLookup(root, "boundary-mappings.json")),
);
const lsoaToLad = (year: number) =>
	(
		JSON.parse(readAtlasLookup(root, lsoaLadMappingsFile(year))) as {
			lsoaToLad: Record<string, string>;
		}
	).lsoaToLad;

const releases = BOUNDARY_PROPERTY_REGION_TYPES.flatMap((type) =>
	Object.entries(BOUNDARY_CATALOG[type].propertyVintages).map(
		([year, path]) => [type, Number(year), path] as const,
	),
);

// The browser reads a location's regions in place of the whole release, then
// filters them exactly as it would have filtered the release.
describe.each(releases)("%s %i properties by region", (type, year, path) => {
	const release = boundaryPropertyRelease(path);
	const published = readJson<{ features: Record<string, unknown>[] }>(
		path,
	).features;
	// Charts read an LSOA's area only on the release conversions land on, and
	// its extent only from the whole release.
	const whole =
		type === "lsoa"
			? published.map(({ bbox: _bbox, areaSqKm, ...properties }) =>
					release === SCALE_TARGETS.lsoa.release
						? { ...properties, areaSqKm }
						: properties,
				)
			: published;
	const keys = [...REGION_CHUNK_KEYS, BOUNDARY_PROPERTY_UNPLACED] as const;
	const byRegion = new Map(
		keys.map((region) => [region, readPart(type, region, release)]),
	);
	const codeOf = (properties: Record<string, unknown>) =>
		getProp(properties, BOUNDARY_CATALOG[type].properties.code);

	it("holds what charts read of the release in the file of every region", () => {
		expect(readPart(type, BOUNDARY_PROPERTY_ALL, release)).toEqual(whole);
	});

	it("holds every feature of the release in one region", () => {
		const byCode = (features: Record<string, unknown>[]) =>
			new Map(features.map((feature) => [codeOf(feature), feature]));
		const split = [...byRegion.values()].flat();
		expect(split).toHaveLength(whole.length);
		expect(byCode(split)).toEqual(byCode(whole));
	});

	it.each(["Greater Manchester", "Wales", "Scotland", "Kent"])(
		"keeps the same %s features as the whole release",
		(location) => {
			const regions = boundaryPropertyRegionsFor(location);
			expect(regions).not.toBeNull();
			const relations = {
				getLadForWard: (code: string) => wardToLad[code],
				lsoaToLad: type === "lsoa" ? lsoaToLad(year) : undefined,
			};
			const filter = (features: Record<string, unknown>[]) =>
				filterFeatures(collection(features), {
					location,
					type,
					relations,
				}).features.map((feature) =>
					codeOf(
						feature.properties as unknown as Record<
							string,
							unknown
						>,
					),
				);
			const read = [...regions!, BOUNDARY_PROPERTY_UNPLACED].flatMap(
				(region) => byRegion.get(region)!,
			);
			expect(new Set(filter(read))).toEqual(new Set(filter(whole)));
		},
	);
});
