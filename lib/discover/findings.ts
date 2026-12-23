import type { LineChartData } from "@/lib/charts/lineChart";
import { LIFE_EXPECTANCY_CHART } from "@/lib/discover/lifeExpectancy";

export type Finding = {
	slug: string;
	topic: string;
	title: string;
	/** The figures behind the title, in a sentence or two below it. */
	standfirst: string;
	/** The periods worth setting side by side, by their name in the chart. */
	keyPeriods: readonly string[];
	/** What the words and marks on the page mean, in plain English. */
	meanings: readonly { term: string; meaning: string }[];
	/** The day it was published, and last rewritten, as YYYY-MM-DD. */
	published: string;
	chart: LineChartData;
};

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

/** Newest first. */
export const FINDINGS: readonly Finding[] = [LIFE_EXPECTANCY_FINDING];

export const findingPath = ({ slug }: Finding) => `/discover/${slug}`;

export const findingDate = ({ published }: Finding) =>
	new Date(`${published}T00:00:00Z`).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});
