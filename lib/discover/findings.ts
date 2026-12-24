import type { LineChartData } from "@/lib/charts/lineChart";
import type { RankedChartData } from "@/lib/charts/rankedChart";
import { CHILD_POVERTY_CHART } from "@/lib/discover/childPoverty";
import { HOUSE_PRICE_GAP_CHART } from "@/lib/discover/housePrices";
import { LIFE_EXPECTANCY_CHART } from "@/lib/discover/lifeExpectancy";

export type Finding = {
	slug: string;
	topic: string;
	title: string;
	/** The figures behind the title, in a sentence or two below it. */
	standfirst: string;
	/** What the words and marks on the page mean, in plain English. */
	meanings: readonly { term: string; meaning: string }[];
	/** The day it was published, and last rewritten, as YYYY-MM-DD. */
	published: string;
	chart: FindingChart;
	/** For a line chart, the periods worth setting side by side, by name. */
	keyPeriods?: readonly string[];
};

export type FindingChart = LineChartData | RankedChartData;

export const LIFE_EXPECTANCY_FINDING: Finding = {
	slug: "life-expectancy-record",
	topic: "Health",
	title: "Life expectancy is at a record high: 83.3 years for women, 79.4 for men",
	standfirst:
		"Since the early 1980s it has risen by 6.4 years for women and 8.5 for men. Most of that came before 2011.",
	keyPeriods: ["1980 to 1982", "2010 to 2012", "2023 to 2025"],
	meanings: [
		{
			term: "Life expectancy",
			meaning:
				"How long people would live on average if death rates stayed as they are now. It is not a forecast for a baby born today.",
		},
		{
			term: "Three-year periods",
			meaning:
				"Each figure covers three years together, so one bad winter does not swing it. The chart shows it at the middle year.",
		},
	],
	published: "2026-12-23",
	chart: LIFE_EXPECTANCY_CHART,
};

export const HOUSE_PRICE_FINDING: Finding = {
	slug: "house-price-gap",
	topic: "Housing",
	title: "A typical home costs £1.13 million in Kensington and £125,000 in Burnley",
	standfirst:
		"Kensington and Chelsea is the most expensive council area in England and Wales, and Burnley the least. The gap is nine times, down from 16 times in 2017.",
	keyPeriods: ["2002", "2017", "2025"],
	meanings: [
		{
			term: "Typical price",
			meaning:
				"The middle one (median): half of homes sold for more and half for less. New builds are not counted.",
		},
		{
			term: "Average",
			meaning: "The same middle price for all of England and Wales.",
		},
		{
			term: "Year to September",
			meaning:
				"Each figure covers homes sold in the 12 months to that September. Prices are not adjusted for inflation.",
		},
	],
	published: "2026-12-24",
	chart: HOUSE_PRICE_GAP_CHART,
};

export const CHILD_POVERTY_FINDING: Finding = {
	slug: "child-poverty-gap",
	topic: "Poverty",
	title: "Four in ten children in Pendle live in low-income families. In Richmond upon Thames it is one in 20",
	standfirst:
		"They are the highest and lowest of the UK's 361 council areas. Across the UK it is 19.3%, or 2.4 million children.",
	meanings: [
		{
			term: "Low-income family",
			meaning:
				"One with less than 60% of the UK's middle (median) income, before housing costs, that also claimed Child Benefit and another benefit such as Universal Credit in the year.",
		},
		{
			term: "Children",
			meaning:
				"Everyone under 16. The figures are provisional and cover the year to March 2025.",
		},
	],
	published: "2026-12-24",
	chart: CHILD_POVERTY_CHART,
};

/** Newest first. */
export const FINDINGS: readonly Finding[] = [
	CHILD_POVERTY_FINDING,
	HOUSE_PRICE_FINDING,
	LIFE_EXPECTANCY_FINDING,
];

export const findingPath = ({ slug }: Finding) => `/discover/${slug}`;

export const findingDate = ({ published }: Finding) =>
	new Date(`${published}T00:00:00Z`).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});
