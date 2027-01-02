import figures from "./figures.json" with { type: "json" };

/**
 * Where one person stands among everyone else: their pay among UK employees
 * and taxpayers, and their household's wealth among people their age. The
 * website and the API both answer from here, so they always agree.
 *
 * `figures.json` is written by pipeline/src/sources/fetch-standing-figures.ts.
 */

const OGL = {
	name: "Open Government Licence v3.0",
	url: "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
};

export const STANDING_SOURCES = {
	pay: {
		title: "Annual Survey of Hours and Earnings, Table 6.7a, 2026 provisional",
		publisher: "Office for National Statistics",
		period: "Year to April 2026",
		coverage: "United Kingdom",
		population:
			"Employees on adult rates who have been in the same job for more than a year",
		url: "https://www.ons.gov.uk/employmentandlabourmarket/peopleinwork/earningsandworkinghours/datasets/agegroupashetable6",
		licence: OGL,
	},
	taxpayers: {
		title: "Percentile points for total income before tax, Table 3.1a",
		publisher: "HM Revenue and Customs",
		period: "Tax year 2023 to 2024",
		coverage: "United Kingdom",
		population: "People who pay income tax",
		url: "https://www.gov.uk/government/statistics/percentile-points-from-1-to-99-for-total-income-before-and-after-tax",
		licence: OGL,
	},
	wealth: {
		title: "Total wealth, Wealth and Assets Survey, Table 2.11",
		publisher: "Office for National Statistics",
		period: "April 2020 to March 2022",
		coverage: "Great Britain",
		population: "People, by the total wealth of the household they live in",
		url: "https://www.ons.gov.uk/peoplepopulationandcommunity/personalandhouseholdfinances/incomeandwealth/datasets/totalwealthwealthingreatbritain",
		licence: OGL,
	},
} as const;

export const PAY_AGE_GROUPS = [
	"18-21",
	"22-29",
	"30-39",
	"40-49",
	"50-59",
	"60+",
] as const;
export type PayAgeGroup = (typeof PAY_AGE_GROUPS)[number];

export const WEALTH_AGE_GROUPS = [
	"16-24",
	"25-34",
	"35-44",
	"45-54",
	"55-64",
	"65+",
] as const;
export type WealthAgeGroup = (typeof WEALTH_AGE_GROUPS)[number];

/** The employees a salary is compared with. */
export const WORKERS = ["fullTime", "all"] as const;
export type Workers = (typeof WORKERS)[number];

/** The youngest age with published pay. */
export const YOUNGEST = 18;
export const OLDEST = 120;

/** The percentiles pay is published at, lowest first. */
export const PAY_PERCENTILES: readonly number[] = figures.pay.percentiles;

/** What each band of household wealth starts at, in pounds. */
export const WEALTH_FLOORS = [
	0, 20_000, 85_000, 200_000, 300_000, 500_000, 1_000_000,
] as const;

/**
 * A place among 100 people, lowest first. The published figures put it
 * between `from` and `to`. `estimate` reads between them, and is missing at
 * the ends, where nothing is published to read between.
 */
export type Place = { from: number; to: number; estimate?: number };

const groupOf = <Group extends string>(
	groups: readonly Group[],
	age: number,
): Group =>
	groups.findLast((group) => age >= Number.parseInt(group, 10)) ?? groups[0]!;

export const payAgeGroup = (age: number) => groupOf(PAY_AGE_GROUPS, age);
export const wealthAgeGroup = (age: number) => groupOf(WEALTH_AGE_GROUPS, age);

/** Annual pay before tax at each of `PAY_PERCENTILES`. */
export const payPoints = (
	workers: Workers,
	group: PayAgeGroup | "all" = "all",
): readonly number[] => figures.pay[workers][group];

/** The percentage of people in each band of household wealth. */
export const wealthShares = (
	group: WealthAgeGroup | "all" = "all",
): readonly number[] => figures.wealth[group];

/** Taxpayers' yearly income before tax at each percentile from 1 to 99. */
export const TAXPAYER_POINTS: readonly number[] = figures.taxpayers;

/** Half of these employees earn less than this. */
export const typicalPay = (
	workers: Workers,
	group: PayAgeGroup | "all" = "all",
) => payPoints(workers, group)[PAY_PERCENTILES.indexOf(50)]!;

/**
 * Pay spreads out as it rises, so a salary's place between two published
 * ones goes by their ratio rather than their difference.
 */
export function payPlace(
	pay: number,
	workers: Workers,
	group: PayAgeGroup | "all" = "all",
): Place {
	const points = payPoints(workers, group);
	const index = points.findLastIndex((point) => pay >= point);
	if (index < 0) return { from: 0, to: PAY_PERCENTILES[0]! };
	const from = PAY_PERCENTILES[index]!;
	const to = PAY_PERCENTILES[index + 1];
	if (to === undefined) return { from, to: 100 };
	const low = points[index]!;
	const share = Math.log(pay / low) / Math.log(points[index + 1]! / low);
	return { from, to, estimate: Math.round(from + (to - from) * share) };
}

/** The salary at a place among 100, the reverse of `payPlace`. */
export function payAt(
	place: number,
	workers: Workers,
	group: PayAgeGroup | "all" = "all",
): number {
	const points = payPoints(workers, group);
	const last = PAY_PERCENTILES.length - 1;
	const held = Math.max(
		PAY_PERCENTILES[0]!,
		Math.min(PAY_PERCENTILES[last]!, place),
	);
	const index = Math.min(
		last - 1,
		PAY_PERCENTILES.findLastIndex((percentile) => held >= percentile),
	);
	const from = PAY_PERCENTILES[index]!;
	const share = (held - from) / (PAY_PERCENTILES[index + 1]! - from);
	return points[index]! * (points[index + 1]! / points[index]!) ** share;
}

/** Where a yearly income stands among people who pay income tax. */
export function taxpayerPlace(income: number): Place {
	const below = TAXPAYER_POINTS.findLastIndex((point) => income >= point) + 1;
	return { from: below, to: below + 1 };
}

/** The band a household's wealth is in, counted from the least wealthy. */
export const wealthBand = (wealth: number) =>
	Math.max(
		0,
		WEALTH_FLOORS.findLastIndex((floor) => wealth >= floor),
	);

/**
 * Where a household's wealth stands among people of an age. Wealth is
 * published in seven wide bands, so there is no estimate within one.
 */
export function wealthPlace(
	wealth: number,
	group: WealthAgeGroup | "all" = "all",
): Place {
	const shares = wealthShares(group);
	const band = wealthBand(wealth);
	const from = shares.slice(0, band).reduce((sum, share) => sum + share, 0);
	// Rounded shares can add up to a little over or under 100.
	return band === shares.length - 1
		? { from: 100 - shares[band]!, to: 100 }
		: { from, to: Math.min(100, from + shares[band]!) };
}
