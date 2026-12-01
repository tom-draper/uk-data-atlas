import type { DeclaredDataset, DeclaredDimension, Json } from "./statistics.ts";
import type {
	Aggregation,
	StatisticsMeasure,
	MeasureStatistic,
} from "./vocabulary.ts";

/**
 * Measures shared by several datasets. A slug means one thing everywhere, and
 * the build refuses two different declarations of it, so shared ones live
 * here.
 */

export const measure = (
	slug: string,
	label: string,
	unit: string,
	statistic: MeasureStatistic,
	aggregation: Aggregation,
	description: string,
	parts?: { numerator: string; denominator: string } | { weight: string },
): StatisticsMeasure => ({
	slug,
	label,
	description,
	unit,
	statistic,
	aggregation,
	...parts,
});

export const HOUSEHOLDS = measure(
	"households",
	"Households",
	"households",
	"count",
	"sum",
	"Number of households.",
);

export const USUAL_RESIDENTS = measure(
	"usual-residents",
	"Usual residents",
	"people",
	"count",
	"sum",
	"Usual residents counted by the census.",
);

export const POPULATION = measure(
	"population",
	"Population",
	"people",
	"count",
	"sum",
	"Mid-year population estimate.",
);

export const LIFE_EXPECTANCY = measure(
	"life-expectancy",
	"Life expectancy at birth",
	"years",
	"mean",
	"none",
	"Average years a newborn would live at the period's mortality rates.",
);

type Records = { readonly [key: string]: Json };

/**
 * The per-100,000-residents figure the compilers add from the population
 * estimate: `value` over the area's mid-year population in population-uk, for
 * `year` or else the part's year, left out where population-uk lacks the
 * area. Mirrors `addPopulationMetrics`, so the sum runs over the ages in the
 * same order.
 */
export const per100k = (
	value: (record: Records) => Json,
	year?: number,
): Pick<DeclaredDataset, "derived" | "computed"> => ({
	derived: {
		"metrics.per100kPopulation":
			"Computed by the compiler from the mid-year population estimate.",
	},
	computed: {
		"metrics.per100kPopulation": (record, _path, context) => {
			const part = context.dataset("population-uk")[
				String(year ?? context.header.year)
			] as Records | undefined;
			const area = (part?.data as Records | undefined)?.[context.code] as
				Records | undefined;
			if (!area) return undefined;
			const total = Object.values(
				(area?.total ?? {}) as Records,
			).reduce<number>((sum, count) => sum + (count as number), 0);
			return total > 0
				? ((value(record) as number) / total) * 100_000
				: null;
		},
	},
});

export const PREMISES = measure(
	"premises",
	"Premises",
	"premises",
	"count",
	"sum",
	"Residential and business premises.",
);

export const SEX: DeclaredDimension = {
	slug: "sex",
	label: "Sex",
	members: [
		{ key: "all", label: "All people" },
		{ key: "male", label: "Male", parent: "all" },
		{ key: "female", label: "Female", parent: "all" },
	],
};

export const ELECTORATE = measure(
	"electorate",
	"Electorate",
	"electors",
	"count",
	"sum",
	"People registered to vote.",
);

export const VALID_VOTES = measure(
	"valid-votes",
	"Valid votes",
	"votes",
	"count",
	"sum",
	"Ballots counted as valid.",
);

export const REJECTED_BALLOTS = measure(
	"rejected-ballots",
	"Rejected ballots",
	"ballots",
	"count",
	"sum",
	"Ballots rejected at the count.",
);

export const TURNOUT = measure(
	"turnout",
	"Turnout",
	"percent",
	"share",
	"weighted_mean",
	"Ballots cast as a percentage of the electorate.",
	// Ballots over the electorate: weighted by the electorate, the combined
	// turnout is the combined ballots over the combined electorate.
	{ weight: "electorate" },
);

export const PARTY_VOTES = measure(
	"party-votes",
	"Party votes",
	"votes",
	"count",
	"sum",
	"Votes for a party's candidates. Where a ward elects several councillors, the votes of the party's highest-polling candidate, so each voter counts once.",
);

export const PARTY_VOTE_SHARE = measure(
	"party-vote-share",
	"Party vote share",
	"percent",
	"share",
	"ratio",
	"Votes for a party as a percentage of valid votes.",
	{ numerator: "party-votes", denominator: "valid-votes" },
);

export const CLAIMANTS = measure(
	"claimants",
	"Claimants",
	"people",
	"count",
	"sum",
	"People claiming unemployment-related benefits (the claimant count).",
);

export const CLAIMANT_RATE = measure(
	"claimant-rate",
	"Claimant rate",
	"percent",
	"rate",
	"none",
	"Claimants as a percentage of residents aged 16 to 64. Published, except for authorities formed in 2023, where the compiler divides by the 2024 mid-year population.",
);

export const CLAIMANT_AGE_GROUP: DeclaredDimension = {
	slug: "age-group",
	label: "Age group",
	members: [
		{ key: "totalCount", code: "16-plus", label: "Aged 16 and over" },
		{
			key: "youthCount",
			code: "16-to-24",
			label: "Aged 16 to 24",
			parent: "totalCount",
		},
	],
};
