import { DEFAULT_STAGE_WEIGHT_MS } from "./scheduler.mjs";

/**
 * Roughly how many seconds each stage takes in a full build on a 4-CPU
 * machine with a 3.5 GB budget. A build with no timings of its own, such as
 * the first on a new checkout, orders its stages by these rather than
 * weighing every stage alike. A stage left out weighs one second. They only
 * order stages, so they need updating only when a stage's time changes a lot.
 */
export const EXPECTED_STAGE_SECONDS = {
	"area-inventory": 36,
	"area-search-index": 10,
	"assemble-atlas": 439,
	"assemble-cache": 14,
	"atlas-lookups": 12,
	"atlas-pages": 89,
	"atlas-release": 11,
	"atlas-sqlite": 248,
	boundaries: 122,
	"build-modules": 143,
	"conversion-backtest": 28,
	"converted-series": 116,
	"crosswalk-inventory": 1811,
	"crosswalk-weights": 141,
	"data-catalog": 95,
	"dataset-cache": 58,
	datasets: 120,
	documents: 213,
	"export-manifest": 175,
	"geometry-store": 153,
	"location-projections": 59,
	"lookup-manifest": 56,
	"map-resource": 483,
	"measure-compatibility": 75,
	"named-locations": 26,
	"notional-elections": 107,
	"place-index": 11,
	"postcode-areas": 174,
	"postcode-counts": 121,
	"postcode-index": 22,
	"relationship-candidates": 30,
	"validation-report": 126,
	"website-datasets": 13,
	"website-lookups": 6,
	"weight-atoms": 158,
};

/** A stage's expected duration when it has no timing of its own. */
export const expectedStageMs = (name) =>
	Object.hasOwn(EXPECTED_STAGE_SECONDS, name)
		? EXPECTED_STAGE_SECONDS[name] * 1000
		: DEFAULT_STAGE_WEIGHT_MS;
