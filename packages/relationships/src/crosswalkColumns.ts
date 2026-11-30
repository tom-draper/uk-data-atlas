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
		if (key === (basis === "area" ? "overlapAreaM2" : "population"))
			return "overlap";
	}
	if (key === "sourceShare") return "check_source_share";
	if (key === "targetShare") return "check_target_share";
	if (key === "overlapAreaM2") return "overlap_area_m2";
	return undefined;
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
