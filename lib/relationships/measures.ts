/** The council measures the Relationships page can plot against each other. */

export type MeasureGroup =
	| "Money and homes"
	| "People"
	| "Life chances"
	| "Getting around"
	| "Politics";

type Format = (value: number) => string;

export type Measure = {
	id: string;
	label: string;
	/** The years the figures cover, as the axis and tooltip show them. */
	year: string;
	group: MeasureGroup;
	/** The dataset its figures come from. */
	dataset: string;
	/** How a sentence names it: "Where child poverty is higher". */
	subject: string;
	/** Whether the subject takes a plural verb. */
	plural?: true;
	format: Format;
	/** The shorter form on an axis. */
	tick: Format;
	/** Drawn and correlated on a log scale, for figures spread over multiples. */
	log?: true;
};

const pounds: Format = (value) =>
	`£${Math.round(value).toLocaleString("en-GB")}`;
const shortPounds: Format = (value) => {
	if (value >= 1_000_000) return `£${value / 1_000_000}m`;
	return value >= 10_000 ? `£${value / 1000}k` : pounds(value);
};
const percent: Format = (value) => `${value.toFixed(1)}%`;
const shortPercent: Format = (value) => `${value}%`;
const years: Format = (value) => `${value.toFixed(1)} years`;
const plain: Format = (value) => value.toLocaleString("en-GB");

const money = { format: pounds, tick: shortPounds };
const share = { format: percent, tick: shortPercent };
const span = { format: years, tick: plain };

export const MEASURES = [
	{
		id: "pay",
		label: "Median pay",
		year: "2025",
		group: "Money and homes",
		dataset: "income",
		subject: "pay",
		...money,
	},
	{
		id: "house-price",
		label: "Average house price",
		year: "2022",
		group: "Money and homes",
		dataset: "house-price",
		subject: "house prices",
		plural: true,
		log: true,
		...money,
	},
	{
		id: "house-price-growth",
		label: "House price growth since 1995",
		year: "1995 to 2022",
		group: "Money and homes",
		dataset: "house-price",
		subject: "house price growth",
		format: (value) => `×${value.toFixed(1)}`,
		tick: (value) => `×${value}`,
	},
	{
		id: "affordability",
		label: "House price to earnings",
		year: "2025",
		group: "Money and homes",
		dataset: "housing-affordability",
		subject: "the cost of a home relative to pay",
		format: (value) => `${value.toFixed(1)}× pay`,
		tick: (value) => `${value}×`,
	},
	{
		id: "ownership",
		label: "Home ownership",
		year: "2021",
		group: "Money and homes",
		dataset: "housing-tenure",
		subject: "home ownership",
		...share,
	},
	{
		id: "private-rent",
		label: "Renting privately",
		year: "2021",
		group: "Money and homes",
		dataset: "housing-tenure",
		subject: "private renting",
		...share,
	},
	{
		id: "council-tax",
		label: "Council tax, band D",
		year: "2026/27",
		group: "Money and homes",
		dataset: "council-tax",
		subject: "council tax",
		...money,
	},
	{
		id: "over-65",
		label: "Aged 65 and over",
		year: "2024",
		group: "People",
		dataset: "population-uk",
		subject: "the share aged 65 and over",
		...share,
	},
	{
		id: "median-age",
		label: "Median age",
		year: "2024",
		group: "People",
		dataset: "population-uk",
		subject: "the median age",
		...span,
	},
	{
		id: "under-18",
		label: "Aged under 18",
		year: "2024",
		group: "People",
		dataset: "population-uk",
		subject: "the share under 18",
		...share,
	},
	{
		id: "density",
		label: "Population density",
		year: "2024",
		group: "People",
		dataset: "population-uk",
		subject: "population density",
		format: (value) =>
			`${Math.round(value).toLocaleString("en-GB")} per km²`,
		tick: plain,
		log: true,
	},
	{
		id: "degree",
		label: "Degree-level qualifications",
		year: "2021",
		group: "Life chances",
		dataset: "qualification",
		subject: "the share with a degree",
		...share,
	},
	{
		id: "child-poverty",
		label: "Child poverty",
		year: "2024/25",
		group: "Life chances",
		dataset: "child-poverty",
		subject: "child poverty",
		...share,
	},
	{
		id: "life-expectancy",
		label: "Life expectancy",
		year: "2022 to 2024",
		group: "Life chances",
		dataset: "life-expectancy",
		subject: "life expectancy",
		...span,
	},
	{
		id: "gcse",
		label: "GCSE English and maths, grade 4+",
		year: "2024/25",
		group: "Life chances",
		dataset: "school-performance",
		subject: "the GCSE pass rate",
		...share,
	},
	{
		id: "good-health",
		label: "In good health",
		year: "2021",
		group: "Life chances",
		dataset: "general-health",
		subject: "the share in good health",
		...share,
	},
	{
		id: "claimants",
		label: "Claiming unemployment benefits",
		year: "April 2026",
		group: "Life chances",
		dataset: "claimant-count",
		subject: "the share claiming unemployment benefits",
		...share,
	},
	{
		id: "no-car",
		label: "Households without a car",
		year: "2021",
		group: "Getting around",
		dataset: "car-availability",
		subject: "the share without a car",
		...share,
	},
	{
		id: "home-working",
		label: "Working from home",
		year: "2021",
		group: "Getting around",
		dataset: "travel-to-work",
		subject: "working from home",
		...share,
	},
	{
		id: "leave",
		label: "Leave vote",
		year: "2016",
		group: "Politics",
		dataset: "brexit",
		subject: "the Leave vote",
		...share,
	},
] as const satisfies readonly Measure[];

export type MeasureId = (typeof MEASURES)[number]["id"];

const BY_ID = new Map<string, Measure>(
	MEASURES.map((measure) => [measure.id, measure]),
);

export const isMeasureId = (id: string | null): id is MeasureId =>
	id !== null && BY_ID.has(id);

export const measureOf = (id: MeasureId): Measure => BY_ID.get(id)!;

/** The measures under each heading of the pickers, in list order. */
export const MEASURE_GROUPS = [
	...Map.groupBy<MeasureGroup, Measure>(MEASURES, ({ group }) => group),
].map(([label, measures]) => ({ label, measures }));

/** Pairs worth a first look, as the page's suggestions. */
export const SUGGESTIONS: readonly {
	label: string;
	x: MeasureId;
	y: MeasureId;
}[] = [
	{
		label: "Do older places own their homes?",
		x: "over-65",
		y: "ownership",
	},
	{
		label: "Does pay keep up with house prices?",
		x: "pay",
		y: "house-price",
	},
	{
		label: "Where did prices rise most?",
		x: "median-age",
		y: "house-price-growth",
	},
	{
		label: "Poverty and life expectancy",
		x: "child-poverty",
		y: "life-expectancy",
	},
	{ label: "Degrees and the Leave vote", x: "degree", y: "leave" },
];

/**
 * A council's code, name, region (its nation outside England) and figure for
 * each of `MEASURES` in order, null where none is published.
 */
export type CouncilRow = readonly [
	code: string,
	name: string,
	region: string,
	values: readonly (number | null)[],
];

const POSITIONS = new Map<string, number>(
	MEASURES.map(({ id }, index) => [id, index]),
);

export const figureOf = ([, , , values]: CouncilRow, id: MeasureId) =>
	values[POSITIONS.get(id)!] ?? null;
