/**
 * A declared dataset's map measure moved onto another boundary set from the
 * converted series the build already holds. Shared by the server reader and
 * the boundary scale control.
 */

/** The boundary sets a converted view can sit on, smallest areas first. */
export const SCALE_GEOGRAPHIES = [
	"lsoa",
	"ward",
	"constituency",
	"localAuthority",
	"countyAndUnitaryAuthority",
	"itl3",
	"ceremonialCounty",
	"itl2",
	"itl1",
] as const;

export type ScaleGeography = (typeof SCALE_GEOGRAPHIES)[number];

/** The release each converted target is built on, and the map year that draws it. */
export const SCALE_TARGETS = {
	lsoa: { release: "2021-12-ew-bgc-v5", boundaryYear: 2021 },
	ward: { release: "2026-05-uk-bgc", boundaryYear: 2026 },
	localAuthority: { release: "2026-05-uk-bgc", boundaryYear: 2026 },
	constituency: { release: "2024-07-uk-bgc", boundaryYear: 2024 },
	countyAndUnitaryAuthority: {
		release: "2025-12-uk-bgc",
		boundaryYear: 2025,
	},
	itl3: { release: "2025-01-uk-bgc-v2", boundaryYear: 2025 },
	ceremonialCounty: { release: "2025-12-ew-bgc", boundaryYear: 2025 },
	itl2: { release: "2025-01-uk-bgc", boundaryYear: 2025 },
	itl1: { release: "2025-01-uk-bgc", boundaryYear: 2025 },
} as const satisfies Partial<
	Record<ScaleGeography, { release: string; boundaryYear: number }>
>;

export type ScaleTarget = keyof typeof SCALE_TARGETS;

export const isScaleTarget = (value: string): value is ScaleTarget =>
	value in SCALE_TARGETS;

/** One notch on the scale, as the server describes it. */
export type ScaleNotch =
	| {
			geography: ScaleTarget;
			state: "exact" | "estimated";
			/** Share of the target's value carried exactly, 0 to 1. */
			exactShare: number;
			/** Share of target areas with a value, 0 to 1. */
			coverage: number;
			/** How values were moved: summed, rebuilt from parts, or carried. */
			rules: string[];
			/** Weight bases used to split source areas, if any were split. */
			bases: string[];
	  }
	| { geography: ScaleTarget; state: "unavailable"; reason: string };

export type ConvertedValues = {
	geography: ScaleTarget;
	release: string;
	boundaryYear: number;
	period: string;
	/**
	 * Area code to its rebuilt record, shaped like the dataset's own records,
	 * for every area the display measure has a value in.
	 */
	records: Record<string, Record<string, unknown>>;
	/** Area code to the share of its value that is estimated, where above 0. */
	estimated: Record<string, number>;
	/**
	 * The dotted paths of record fields that are counts summed over areas,
	 * whose size grows and shrinks with the areas they are drawn on.
	 */
	sums?: string[];
};

export type ConversionManifest = {
	dataset: string;
	measure: string;
	period: string | null;
	notches: ScaleNotch[];
};

/**
 * Every manifest of a dataset the build could work out, keyed by
 * `manifestKey`, so the map reads one static file per dataset rather than
 * asking the server to build each target's view to learn its state.
 */
export type ConversionManifests = {
	dataset: string;
	manifests: Record<string, Pick<ConversionManifest, "period" | "notches">>;
};

/** The key of a measure and year in `ConversionManifests`. */
export const manifestKey = (measure: string, year: number | undefined) =>
	`${measure}/${year ?? "latest"}`;

/** The URL path the map reads a dataset's manifests from. */
export const conversionManifestsUrl = (dataset: string) =>
	`/data/conversion-manifests/${dataset}.json`;
