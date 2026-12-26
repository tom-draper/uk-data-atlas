import type { BoundaryData, BoundaryGeojson } from "@lib/types";
import {
	BOUNDARY_PROPERTY_ALL,
	BOUNDARY_PROPERTY_UNPLACED,
	boundaryPropertyPartPath,
	boundaryPropertyRelease,
	isBoundaryPropertyRegionType,
	REGION_CHUNK_KEYS,
	type BoundaryPropertyRegionType,
	type RegionChunkKey,
} from "@uk-data-atlas/datasets";
import { withCDN } from "../cdn";
import { regionChunksForLocation } from "../datasetRegionChunks";
import {
	fetchBoundaryProperties,
	fetchBoundaryPropertyPart,
	type BoundaryPropertyReleases,
} from "./boundaries";
import {
	BOUNDARY_CATALOG,
	BOUNDARY_TYPES,
	boundaryYears,
	type BoundaryType,
} from "./catalog";

export const EMPTY_BOUNDARY_DATA: BoundaryData = Object.fromEntries(
	BOUNDARY_TYPES.map((type) => [
		type,
		Object.fromEntries(boundaryYears(type).map((year) => [year, null])),
	]),
) as BoundaryData;

export type BoundaryGroupLoad = {
	data: Record<number, BoundaryGeojson>;
	/** One message per vintage that could not be fetched. */
	failures: string[];
};

type PropertiesFetcher = (path: string) => Promise<BoundaryGeojson>;
type PartFetcher = (path: string) => Promise<BoundaryPropertyReleases>;

/**
 * The regions whose properties a location view needs, or null to read every
 * region: for the UK, an unknown location, or one spanning so many regions
 * that one file of them all beats a request per region.
 */
export const boundaryPropertyRegionsFor = (
	location: string | null | undefined,
): readonly RegionChunkKey[] | null => {
	if (!location || location === "United Kingdom") return null;
	const regions = regionChunksForLocation(location);
	if (!regions || regions.length * 4 > REGION_CHUNK_KEYS.length) return null;
	return [...regions].sort(
		(a, b) => REGION_CHUNK_KEYS.indexOf(a) - REGION_CHUNK_KEYS.indexOf(b),
	);
};

/**
 * Every release read from the files that hold them together: one for the whole
 * UK, or one per region beside the features nobody could place. Features
 * joined from several files are renumbered, as each numbers its own from one.
 */
const fetchPropertyParts = async (
	type: BoundaryPropertyRegionType,
	regions: readonly RegionChunkKey[] | null,
	fetchPart: PartFetcher,
): Promise<Record<number, BoundaryGeojson>> => {
	const keys = regions
		? [...regions, BOUNDARY_PROPERTY_UNPLACED]
		: [BOUNDARY_PROPERTY_ALL];
	const parts = await Promise.all(
		keys.map((part) =>
			fetchPart(withCDN(boundaryPropertyPartPath(type, part))),
		),
	);
	return Object.fromEntries(
		Object.entries(BOUNDARY_CATALOG[type].propertyVintages).map(
			([year, path]) => {
				const release = boundaryPropertyRelease(path);
				const held = parts.map((part) => {
					const collection = part[release];
					if (!collection)
						throw new Error(`No ${type} properties for ${release}`);
					return collection;
				});
				if (held.length === 1) return [year, held[0]!];
				let id = 0;
				return [
					year,
					{
						...held[0]!,
						features: held.flatMap(({ features }) =>
							features.map((feature) => ({
								...feature,
								id: ++id,
							})),
						),
					},
				];
			},
		),
	);
};

/**
 * Every vintage of a geography read from its own whole properties file, which
 * holds what the combined files leave out: the extent and area of every LSOA.
 */
export const fetchWholeReleases = async (
	type: BoundaryType,
	fetchProperties: PropertiesFetcher = fetchBoundaryProperties,
): Promise<BoundaryGroupLoad> => {
	const paths = BOUNDARY_CATALOG[type].propertyVintages;
	const years = Object.keys(paths).map(Number);
	const settled = await Promise.allSettled(
		years.map(
			async (year) =>
				[
					year,
					await fetchProperties(paths[year as keyof typeof paths]),
				] as const,
		),
	);
	const data = Object.fromEntries(
		settled
			.filter(
				(
					r,
				): r is PromiseFulfilledResult<
					readonly [number, BoundaryGeojson]
				> => r.status === "fulfilled",
			)
			.map((r) => r.value),
	);
	const failures: string[] = [];
	settled.forEach((result, index) => {
		if (result.status !== "rejected") return;
		const message = `Could not load ${type} boundaries for ${years[index]}: ${
			result.reason instanceof Error
				? result.reason.message
				: String(result.reason)
		}`;
		console.error(`[boundaries] ${message}`);
		failures.push(message);
	});

	return { data, failures };
};

/**
 * Fetch every vintage of a geography as properties rather than geometry.
 *
 * Charts aggregate over codes and attributes, not coordinates. Geometry for
 * the one vintage being drawn is fetched separately by the map, avoiding the
 * cost of retaining every boundary release in memory. Given regions, a
 * geography split by region reads only those, which must cover every local
 * authority its location filter will keep. If the files holding its releases
 * together cannot be read, each release is read whole instead.
 */
export const fetchBoundaryPropertyGroup = async (
	type: BoundaryType,
	regions: readonly RegionChunkKey[] | null = null,
	fetchProperties: PropertiesFetcher = fetchBoundaryProperties,
	fetchPart: PartFetcher = fetchBoundaryPropertyPart,
): Promise<BoundaryGroupLoad> => {
	if (isBoundaryPropertyRegionType(type)) {
		try {
			return {
				data: await fetchPropertyParts(type, regions, fetchPart),
				failures: [],
			};
		} catch (error) {
			console.warn(
				`[boundaries] Reading ${type} releases whole after their combined file failed:`,
				error,
			);
		}
	}
	return fetchWholeReleases(type, fetchProperties);
};
