import type { SourceName } from "../sources.ts";
import type { DatasetTopic } from "../taxonomy.ts";

export const SCOTLAND = {
	nation: "scotland",
	folder: "census-2022-scotland-data-zone",
	archive: "Datazone2022.zip",
	year: 2022,
} as const;

export const NORTHERN_IRELAND = {
	nation: "northern-ireland",
	folder: "census-2021-northern-ireland",
	archive:
		"census-2021-main-statistics-for-northern-ireland-phase-1-all-tables.zip",
	year: 2021,
} as const;

export const SDC =
	"Scotland's Census 2022 applies statistical disclosure control, so cells need not add to their totals. The files show a small count removed as a dash, read here as zero.";

export const NI_SDC =
	"NISRA applies statistical disclosure control to the 2021 census tables.";

export const nationCensusUnit = (universe: string) => {
	if (/^All (?:occupied )?household spaces$/.test(universe))
		return "household spaces";
	if (/^All (?:occupied )?households$/.test(universe)) return "households";
	return "people";
};

export type NationCensusCategory =
	| string
	| readonly [source: string, label: string]
	| readonly [suffix: string, source: string, label: string];

/** A census table's metadata, light enough for the web bundle. */
export type NationCensusTable = {
	dataset: string;
	nation: "scotland" | "northern-ireland";
	table: string;
	title: string;
	folder: SourceName;
	archive: string;
	entry: string;
	year: 2021 | 2022;
	topic: DatasetTopic;
	universe: string;
	districts?: true;
	/** The first category, the published total for the table's universe. */
	total: NationCensusCategory;
};

/** A table's notes and the categories after its total, read only when building. */
export type NationCensusDetail = {
	notes: readonly string[];
	categories: readonly NationCensusCategory[];
};

export type StandaloneNationCensus = Omit<NationCensusTable, "total"> & {
	categories: readonly NationCensusCategory[];
	notes: readonly string[];
};

/** The stable member code and publisher heading for a census category. */
export const nationCensusCategory = (
	category: NationCensusCategory,
): readonly [suffix: string, source: string, label: string] => {
	if (typeof category !== "string" && category.length === 3) return category;
	const [source, label] =
		typeof category === "string" ? [category, category] : category;
	const suffix = label
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	return [suffix, source, label];
};

export const nationCensusTitle = (
	table: Pick<NationCensusTable, "nation" | "year" | "title">,
) =>
	`${table.nation === "scotland" ? "Scotland's Census" : "Northern Ireland Census"} ${table.year}: ${table.title}`;
