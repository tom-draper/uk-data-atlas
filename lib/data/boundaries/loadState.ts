import type { BoundaryData } from "@/lib/types";
import {
	REGION_CHUNK_KEYS,
	type RegionChunkKey,
} from "@uk-data-atlas/datasets";
import type { BoundaryType } from "./catalog";
import type { BoundaryGroupLoad } from "./propertyLoader";

export type BoundaryGroupResult = readonly [BoundaryType, BoundaryGroupLoad];

/** A geography is complete only when every requested vintage was available. */
export const completedBoundaryTypes = (
	groups: readonly BoundaryGroupResult[],
): BoundaryType[] =>
	groups
		.filter(([, { failures }]) => failures.length === 0)
		.map(([type]) => type);

/**
 * Add fetched property vintages without discarding prior successful loads.
 *
 * A partial retry should fill a previously failed vintage, not replace the
 * complete set with only whichever files happened to succeed this time.
 */
export const mergeBoundaryGroups = (
	previous: BoundaryData,
	groups: readonly BoundaryGroupResult[],
): BoundaryData => {
	const fetched: Partial<BoundaryData> = {};
	for (const [type, { data }] of groups)
		fetched[type] = { ...previous[type], ...data };
	return { ...previous, ...fetched };
};

/** What a geography holds: every feature, or only these regions' features. */
export type BoundaryCoverage = "all" | readonly RegionChunkKey[];

/**
 * What to fetch so a geography covers the wanted regions (null: all of it),
 * or null when what it holds already does. Regions held are kept, so moving
 * back to an earlier location needs nothing new; their files are cached.
 */
export const boundaryCoverageToLoad = (
	held: BoundaryCoverage | undefined,
	wanted: readonly RegionChunkKey[] | null,
): BoundaryCoverage | null => {
	if (held === "all") return null;
	if (!wanted) return "all";
	if (held && wanted.every((region) => held.includes(region))) return null;
	const union = new Set([...(held ?? []), ...wanted]);
	return REGION_CHUNK_KEYS.filter((region) => union.has(region));
};
