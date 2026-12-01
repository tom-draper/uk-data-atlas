/**
 * Ward and LSOA properties sidecars are also served split by region, so a
 * location view reads only the regions it falls in. The build writes them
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

/**
 * Where one region of a release's properties is served, derived from the
 * release's properties path (which may carry a host or a version query).
 * Kept outside `/data/boundaries/`, which the tile linker prunes.
 */
export const boundaryPropertyRegionPath = (
	propertiesPath: string,
	region: RegionChunkKey | typeof BOUNDARY_PROPERTY_UNPLACED,
) =>
	propertiesPath
		.replace("/data/boundaries/", `${BOUNDARY_PROPERTY_REGION_ROOT}/`)
		.replace("/properties.json", `/${region}.json`);
