/**
 * The council finder on the download page: the figures it filters on, the
 * goals it starts from, and the query those filters amount to.
 */

export type FilterId =
	| "homes"
	| "gcse"
	| "air"
	| "fibre"
	| "pay"
	| "residents"
	| "claimants"
	| "poverty";

export interface FinderFilter {
	label: string;
	measure: string;
	/** The breakdown to read, for a measure that has one. */
	members?: string;
	period: string;
	/** The period as a reader would say it. */
	when: string;
	/** Which side of the limit is kept. */
	keep: "above" | "below";
	step: number;
	format: (value: number) => string;
}

const percent = (value: number) => `${Math.round(value)}%`;

export const FILTERS: Readonly<Record<FilterId, FinderFilter>> = {
	homes: {
		label: "Home price to yearly pay",
		measure: "house-price-to-earnings-ratio",
		period: "2025",
		when: "2025",
		keep: "below",
		step: 0.1,
		format: (value) => `${value.toFixed(1)}×`,
	},
	gcse: {
		label: "Pupils passing English and maths",
		measure: "gcse-english-maths-grade-4",
		period: "2024/25",
		when: "2024/25",
		keep: "above",
		step: 1,
		format: percent,
	},
	air: {
		label: "Fine particles in the air",
		measure: "pm25-population-weighted",
		period: "2024",
		when: "2024",
		keep: "below",
		step: 0.1,
		format: (value) => `${value.toFixed(1)} µg/m³`,
	},
	fibre: {
		label: "Homes that can get full fibre",
		measure: "broadband-availability",
		members: "broadband-speed=full-fibre",
		period: "2025-07",
		when: "July 2025",
		keep: "above",
		step: 1,
		format: percent,
	},
	pay: {
		label: "Typical yearly pay",
		measure: "gross-annual-pay",
		members: "pay-statistic=median; earnings-place=residence",
		period: "2025",
		when: "2025",
		keep: "above",
		step: 500,
		format: (value) => `£${(value / 1000).toFixed(1)}k`,
	},
	residents: {
		label: "Residents",
		measure: "population",
		members: "sex=all",
		period: "2024",
		when: "2024",
		keep: "above",
		step: 10_000,
		format: (value) =>
			value >= 1_000_000
				? `${(value / 1_000_000).toFixed(1)}m`
				: `${Math.round(value / 1000)}k`,
	},
	claimants: {
		label: "Claiming unemployment benefits",
		measure: "claimant-rate",
		period: "2026-10",
		when: "October 2026",
		keep: "above",
		step: 0.1,
		format: (value) => `${value.toFixed(1)}%`,
	},
	poverty: {
		label: "Children in low-income families",
		measure: "children-in-relative-low-income-rate",
		period: "2024-25",
		when: "2024-25",
		keep: "above",
		step: 1,
		format: percent,
	},
};

export const FILTER_IDS = Object.keys(FILTERS) as FilterId[];

export interface Goal {
	id: string;
	label: string;
	/** The filters shown for this goal, each with the limit it starts at. */
	limits: readonly (readonly [FilterId, number])[];
}

export const GOALS: readonly Goal[] = [
	{
		id: "family",
		label: "Settle a family",
		limits: [
			["homes", 7.5],
			["gcse", 68],
			["air", 7],
			["fibre", 75],
		],
	},
	{
		id: "office",
		label: "Open an office",
		limits: [
			["residents", 200_000],
			["pay", 34_000],
			["fibre", 80],
			["homes", 10],
		],
	},
	{
		id: "charity",
		label: "Focus a charity",
		limits: [
			["poverty", 25],
			["claimants", 5],
			["gcse", 45],
			["residents", 100_000],
		],
	},
];

export interface FinderCouncil {
	code: string;
	name: string;
	/** Where it is, in the units of the first zoom level. */
	x: number;
	y: number;
	/** One figure per entry of `FILTER_IDS`, null where none is published. */
	values: readonly (number | null)[];
}

export type Limits = readonly (readonly [FilterId, number])[];

const VALUE_INDEX = Object.fromEntries(
	FILTER_IDS.map((id, index) => [id, index]),
) as Record<FilterId, number>;

export const valueOf = (council: FinderCouncil, id: FilterId) =>
	council.values[VALUE_INDEX[id]];

/** A council with no figure for a filter does not pass it. */
export const passes = (council: FinderCouncil, limits: Limits) =>
	limits.every(([id, limit]) => {
		const value = valueOf(council, id);
		if (value === null) return false;
		return FILTERS[id].keep === "above" ? value >= limit : value <= limit;
	});

/** The query that returns the same shortlist from the database. */
export const finderSql = (limits: Limits) => `SELECT area_code, area_name
FROM v_observation_default
WHERE geography = 'localAuthority' AND release = '2026-05-uk-bgc'
  AND area_code LIKE 'E%'
  AND (${limits
		.map(([id, limit]) => {
			const { measure, members, period, keep } = FILTERS[id];
			return `(measure = '${measure}' AND period = '${period}'${
				members ? `\n        AND members = '${members}'` : ""
			}\n        AND value ${keep === "above" ? ">=" : "<="} ${limit})`;
		})
		.join("\n    OR ")})
GROUP BY area_code, area_name
HAVING count(*) = ${limits.length}
ORDER BY area_name;`;
