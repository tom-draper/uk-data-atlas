/**
 * Ward and LSOA properties are also served with every release together, split
 * by region, so a location view reads only the regions it falls in and a
 * release's names and codes compress against its neighbours'. The build writes them
 * (`pipeline/src/precompile/boundaryPropertyRegions.ts`) and the browser reads
 * them (`lib/data/boundaries/propertyLoader.ts`) through these paths.
 */
import type { BoundaryType } from "./catalog.ts";

/** English regions by code, then the devolved nations, as the build splits them. */
export const REGION_CHUNK_KEYS = [
	"E12000001",
	"E12000002",
	"E12000003",
	"E12000004",
	"E12000005",
	"E12000006",
	"E12000007",
	"E12000008",
	"E12000009",
	"Scotland",
	"Wales",
	"Northern Ireland",
] as const;

export type RegionChunkKey = (typeof REGION_CHUNK_KEYS)[number];

/**
 * The families split by region: the large ones, whose location filter works
 * through a local authority, which is what places a feature in a region.
 */
export const BOUNDARY_PROPERTY_REGION_TYPES = [
	"ward",
	"lsoa",
] as const satisfies readonly BoundaryType[];

export type BoundaryPropertyRegionType =
	(typeof BOUNDARY_PROPERTY_REGION_TYPES)[number];

export const isBoundaryPropertyRegionType = (
	type: BoundaryType,
): type is BoundaryPropertyRegionType =>
	(BOUNDARY_PROPERTY_REGION_TYPES as readonly string[]).includes(type);

/** Features with no known local authority, read beside every region. */
export const BOUNDARY_PROPERTY_UNPLACED = "unplaced" as const;

export const BOUNDARY_PROPERTY_REGION_ROOT = "/data/boundary-regions";

/** Every feature of the family in one file, for views across the UK. */
export const BOUNDARY_PROPERTY_ALL = "all" as const;

export type BoundaryPropertyPart =
	| RegionChunkKey
	| typeof BOUNDARY_PROPERTY_UNPLACED
	| typeof BOUNDARY_PROPERTY_ALL;

/** Where one part of a family's properties is served, across its releases. */
export const boundaryPropertyPartPath = (
	type: BoundaryPropertyRegionType,
	part: BoundaryPropertyPart,
) => `${BOUNDARY_PROPERTY_REGION_ROOT}/${type}/${part}.json`;

/**
 * The release a properties path belongs to, as a part file keys it. The path
 * may carry a host or a version query.
 */
export const boundaryPropertyRelease = (propertiesPath: string): string => {
	const release = /\/data\/boundaries\/[^/]+\/([^/]+)\/properties\.json/.exec(
		propertiesPath,
	)?.[1];
	if (!release)
		throw new Error(`${propertiesPath} is not a boundary properties path`);
	return release;
};

type Properties = Record<string, unknown>;

/** One release's features as a column of values per property. */
export type BoundaryPropertyColumns = {
	fields: string[];
	/** Per field, a value per feature, null where a feature has none. */
	values: unknown[][];
};

export type BoundaryPropertyPartFile = {
	releases: Record<string, BoundaryPropertyColumns>;
};

export const encodeBoundaryProperties = (
	features: readonly Properties[],
): BoundaryPropertyColumns => {
	const fields = [...new Set(features.flatMap(Object.keys))];
	return {
		fields,
		values: fields.map((field) =>
			features.map((properties) => properties[field] ?? null),
		),
	};
};

export const decodeBoundaryProperties = ({
	fields,
	values,
}: BoundaryPropertyColumns): Properties[] =>
	Array.from({ length: values[0]?.length ?? 0 }, (_, row) => {
		const properties: Properties = {};
		for (let column = 0; column < fields.length; column++) {
			const value = values[column]![row];
			if (value !== null) properties[fields[column]!] = value;
		}
		return properties;
	});
