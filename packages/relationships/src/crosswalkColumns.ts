/**
 * How crosswalk fields map to atlas.sqlite columns. The pipeline writes with
 * these and the relationships reader reads with them, so they cannot drift.
 */
import {
	CROSSWALK_EDGE_CHANGES,
	CROSSWALK_EDGE_RELATIONS,
} from "@uk-data-atlas/atlas-db";

/** Source fields beyond `code` and `labels`, and the column holding each. */
export const SOURCE_FIELDS: Record<string, string> = {
	areaM2: "area_m2",
	population: "population",
	coverage: "coverage",
};

/** Target fields with the same place whatever the crosswalk's weighting. */
export const EDGE_FIELDS: Record<string, string> = {
	relation: "relation",
	change: "change",
	containedShare: "contained_share",
	outsideWidthM: "outside_width_m",
	match: "match",
	widestDifferenceM: "widest_difference_m",
	claimedDifferenceM: "claimed_difference_m",
};

/** Where a target field is stored, given the crosswalk's weight basis. */
export const targetColumn = (key: string, basis: string | null) => {
	if (key in EDGE_FIELDS) return EDGE_FIELDS[key]!;
	if (basis !== null) {
		if (key === "weight") return "weight";
		if (key === "sourceShare") return "source_share";
		if (key === "targetShare") return "target_share";
		if (key === (basis === "area" ? "overlapAreaM2" : basis))
			return "overlap";
	}
	if (key === "sourceShare") return "check_source_share";
	if (key === "targetShare") return "check_target_share";
	if (key === "overlapAreaM2") return "overlap_area_m2";
	return undefined;
};

/**
 * A crosswalk weighted on several bases lists them in `weighting.bases`, and
 * each target holds one entry per basis under `bases`. These are the fields of
 * an entry and the crosswalk_weight column of each, in field order.
 */
export const BASIS_WEIGHT_FIELDS: Record<string, string> = {
	weight: "weight",
	overlap: "overlap",
	sourceShare: "source_share",
	targetShare: "target_share",
};

/** The bases a crosswalk is weighted on when it lists several. */
export const weightingBases = (weighting: unknown): string[] | undefined => {
	const bases = (weighting as { bases?: unknown } | null)?.bases;
	return Array.isArray(bases) ? (bases as string[]) : undefined;
};

/** Edge columns stored as codes, each with the names it stands for. */
export const EDGE_CODES = {
	relation: CROSSWALK_EDGE_RELATIONS,
	change: CROSSWALK_EDGE_CHANGES,
} as const;
export const EDGE_COLUMNS = Object.keys(EDGE_CODES) as Array<
	keyof typeof EDGE_CODES
>;
export const CHECK_COLUMNS = [
	"contained_share",
	"outside_width_m",
	"match",
	"widest_difference_m",
	"claimed_difference_m",
	"check_source_share",
	"check_target_share",
	"overlap_area_m2",
];
export const WEIGHT_COLUMNS = [
	"weight",
	"overlap",
	"source_share",
	"target_share",
];
