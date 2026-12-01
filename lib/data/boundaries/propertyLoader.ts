import type { BoundaryData, BoundaryGeojson } from "@lib/types";
import {
	BOUNDARY_PROPERTY_UNPLACED,
	boundaryPropertyRegionPath,
	isBoundaryPropertyRegionType,
	REGION_CHUNK_KEYS,
	type RegionChunkKey,
} from "@uk-data-atlas/datasets";
import { regionChunksForLocation } from "../datasetRegionChunks";
import { fetchBoundaryProperties } from "./boundaries";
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

/**
 * The regions whose properties a location view needs, or null to read whole
 * releases: for the UK, an unknown location, or one spanning so many regions
 * that one file per release beats a request per region.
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
 * One release read region by region, with the features nobody could place.
 * Features are renumbered, as each file numbers its own from one. A region
 * that cannot be read falls back to the whole release.
 */
const fetchPropertyRegions = async (
	path: string,
	regions: readonly RegionChunkKey[],
	fetchProperties: PropertiesFetcher,
): Promise<BoundaryGeojson> => {
	try {
		const parts = await Promise.all(
			[...regions, BOUNDARY_PROPERTY_UNPLACED].map((region) =>
				fetchProperties(boundaryPropertyRegionPath(path, region)),
			),
		);
		let id = 0;
		return {
			...parts[0]!,
			features: parts.flatMap((part) =>
				part.features.map((feature) => ({ ...feature, id: ++id })),
			),
		};
	} catch (error) {
		console.warn(
			`[boundaries] Reading the whole of ${path} after a region failed:`,
			error,
		);
		return fetchProperties(path);
	}
};

/**
 * Fetch every vintage of a geography as properties rather than geometry.
 *
 * Charts aggregate over codes and attributes, not coordinates. Geometry for
 * the one vintage being drawn is fetched separately by the map, avoiding the
 * cost of retaining every boundary release in memory. Given regions, a
 * geography split by region reads only those, which must cover every local
 * authority its location filter will keep.
 */
export const fetchBoundaryPropertyGroup = async (
	type: BoundaryType,
	regions: readonly RegionChunkKey[] | null = null,
	fetchProperties: PropertiesFetcher = fetchBoundaryProperties,
): Promise<BoundaryGroupLoad> => {
	const paths = BOUNDARY_CATALOG[type].propertyVintages;
	const years = Object.keys(paths).map(Number);
	const byRegion = regions && isBoundaryPropertyRegionType(type);
	const settled = await Promise.allSettled(
		years.map(async (year) => {
			const path = paths[year as keyof typeof paths];
			return [
				year,
				byRegion
					? await fetchPropertyRegions(path, regions, fetchProperties)
					: await fetchProperties(path),
			] as const;
		}),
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
