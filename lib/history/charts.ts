import type { LineChartData } from "@/lib/charts/lineChart";
import { LIFE_EXPECTANCY_FINDING, findingPath } from "@/lib/discover/findings";
import {
	LIFE_EXPECTANCY_CHART,
	LIFE_TABLES,
} from "@/lib/discover/lifeExpectancy";
import {
	COUNCIL_TAX_CHART,
	COUNCIL_TAX_LATEST,
	COUNCIL_TAX_SOURCE,
} from "./councilTax";
import { CRIME_CHART, CRIME_LATEST, CRIME_SOURCE } from "./crime";
import file from "./series.json";
import type { HistoryFile, HistorySeries } from "./types";

const SERIES: HistoryFile = file;

const BLUE = "#257de0";
const ORANGE = "#f47230";

type HistoryLink = { label: string; href: string };

export type HistoryChart = {
	id: string;
	/** Each line's newest figure, and when they are for. */
	latest: { values: number[]; when: string };
	/** Sums the line up by its ends, or by its highest and lowest years. */
	summary: "change" | "range";
	/** What the figure counts, and what to know before reading it. */
	note: string;
	source: HistoryLink;
	links?: HistoryLink[];
	chart: LineChartData;
};

export type HistorySection = {
	id: string;
	title: string;
	charts: HistoryChart[];
};

type Line = { name: string; color: string; series: HistorySeries };

const latestOf = (...series: HistorySeries[]): HistoryChart["latest"] => ({
	values: series.map(({ latest }) => latest.value),
	when: `in ${series[0]!.latest.when}`,
});

/** The chart of one or more series that cover the same years. */
function yearlyChart(
	lines: Line[],
	{
		divide = 1,
		yearName = String,
		...chart
	}: Omit<LineChartData, "points" | "series" | "periodLabel"> & {
		divide?: number;
		yearName?: (year: number) => string;
	},
): LineChartData {
	const { from, values } = lines[0]!.series;
	for (const { name, series } of lines) {
		if (series.from !== from || series.values.length !== values.length) {
			throw new Error(`${chart.title}: ${name} covers other years`);
		}
	}
	return {
		...chart,
		periodLabel: "Year",
		points: values.map((_, index) => ({
			at: from + index,
			name: yearName(from + index),
			values: lines.map(({ series }) => series.values[index]! / divide),
		})),
		series: lines.map(({ name, color }) => ({ name, color })),
	};
}

const ons = (path: string): HistoryLink => ({
	label: "Office for National Statistics",
	href: `https://www.ons.gov.uk${path}`,
});

const endOf = (year: number) => `End of ${year}`;

const lifeLatest = LIFE_EXPECTANCY_CHART.points.at(-1)!;

export const HISTORY: readonly HistorySection[] = [
	{
		id: "prices",
		title: "Prices and interest rates",
		charts: [
			{
				id: "inflation",
				latest: latestOf(SERIES.cpi),
				summary: "range",
				note: "How much more the same shopping costs than a year before (the Consumer Prices Index), averaged over each year.",
				source: ons(
					"/economy/inflationandpriceindices/timeseries/d7g7/mm23",
				),
				chart: yearlyChart(
					[{ name: "Inflation", color: BLUE, series: SERIES.cpi }],
					{
						title: "Inflation",
						digits: 1,
						suffix: "%",
						ticks: [0, 2, 4, 6, 8, 10],
						years: [1990, 2000, 2010, 2020],
					},
				),
			},
			{
				id: "rpi",
				latest: latestOf(SERIES.rpi),
				summary: "range",
				note: "The Retail Prices Index goes back further. It usually comes out higher, and is no longer an official national statistic, but rail fares and student loans have long followed it.",
				source: ons(
					"/economy/inflationandpriceindices/timeseries/czbh/mm23",
				),
				chart: yearlyChart(
					[{ name: "RPI", color: BLUE, series: SERIES.rpi }],
					{
						title: "Inflation since the 1940s (RPI)",
						digits: 1,
						suffix: "%",
						ticks: [0, 5, 10, 15, 20, 25],
						years: [1950, 1970, 1990, 2010],
					},
				),
			},
			{
				id: "bank-rate",
				latest: {
					values: [SERIES.bankRate.latest.value],
					when: `since ${SERIES.bankRate.latest.when}`,
				},
				summary: "range",
				note: "Bank Rate, which the Bank of England sets and which leads what mortgages cost and savings earn. The chart shows where it stood at the end of each year.",
				source: {
					label: "Bank of England",
					href: "https://www.bankofengland.co.uk/boeapps/database/Bank-Rate.asp",
				},
				chart: yearlyChart(
					[
						{
							name: "Bank Rate",
							color: BLUE,
							series: SERIES.bankRate,
						},
					],
					{
						title: "Interest rates",
						digits: 2,
						suffix: "%",
						ticks: [0, 5, 10, 15, 20],
						years: [1980, 1990, 2000, 2010, 2020],
						yearName: endOf,
					},
				),
			},
			{
				id: "house-prices",
				latest: latestOf(SERIES.housePrice),
				summary: "change",
				note: "The average price of a home sold, over each year. It does not take out inflation, so part of the rise is money being worth less.",
				source: {
					label: "HM Land Registry, UK House Price Index",
					href: "https://www.gov.uk/government/collections/uk-house-price-index-reports",
				},
				links: [
					{
						label: "House prices by area",
						href: "/topics/house-prices",
					},
				],
				chart: yearlyChart(
					[
						{
							name: "Average price",
							color: BLUE,
							series: SERIES.housePrice,
						},
					],
					{
						title: "House prices",
						digits: 0,
						prefix: "£",
						ticks: [0, 100_000, 200_000, 300_000],
						years: [1970, 1980, 1990, 2000, 2010, 2020],
					},
				),
			},
			{
				id: "council-tax",
				latest: COUNCIL_TAX_LATEST,
				summary: "change",
				note: "The average yearly bill in England for a home in Band D, with police, fire and parish charges included. It does not take out inflation, so part of the rise is money being worth less.",
				source: COUNCIL_TAX_SOURCE,
				links: [
					{
						label: "Council tax by area",
						href: "/maps/england/council-tax",
					},
				],
				chart: COUNCIL_TAX_CHART,
			},
		],
	},
	{
		id: "work",
		title: "Work and pay",
		charts: [
			{
				id: "pay",
				latest: latestOf(SERIES.pay, SERIES.realPay),
				summary: "change",
				note: "Average weekly pay before tax in Great Britain, bonuses included. Real pay takes out inflation, by putting every year in 2015 prices.",
				source: ons(
					"/employmentandlabourmarket/peopleinwork/earningsandworkinghours/timeseries/kab9/emp",
				),
				links: [
					{
						label: "Income by area in England",
						href: "/maps/england/income",
					},
				],
				chart: yearlyChart(
					[
						{ name: "Pay", color: ORANGE, series: SERIES.pay },
						{
							name: "Real pay",
							color: BLUE,
							series: SERIES.realPay,
						},
					],
					{
						title: "Weekly pay",
						digits: 0,
						prefix: "£",
						ticks: [0, 200, 400, 600, 800],
						years: [2000, 2010, 2020],
					},
				),
			},
			{
				id: "unemployment",
				latest: latestOf(SERIES.unemployment),
				summary: "range",
				note: "The share of people aged 16 and over, in work or looking for it, who are out of work. A month's figure covers the three months around it.",
				source: ons(
					"/employmentandlabourmarket/peoplenotinwork/unemployment/timeseries/mgsx/lms",
				),
				links: [
					{
						label: "Unemployment by area in England",
						href: "/maps/england/unemployment",
					},
				],
				chart: yearlyChart(
					[
						{
							name: "Unemployment",
							color: BLUE,
							series: SERIES.unemployment,
						},
					],
					{
						title: "Unemployment",
						digits: 1,
						suffix: "%",
						ticks: [0, 3, 6, 9, 12],
						years: [1980, 1990, 2000, 2010, 2020],
					},
				),
			},
		],
	},
	{
		id: "economy",
		title: "The economy",
		charts: [
			{
				id: "gdp-per-head",
				latest: latestOf(SERIES.gdpPerHead),
				summary: "change",
				note: "Everything the UK produces in a year, shared equally between everyone living here. In 2024 prices, so inflation is taken out.",
				source: ons(
					"/economy/grossdomesticproductgdp/timeseries/ihxw/ukea",
				),
				links: [
					{
						label: "GDP by area",
						href: "/maps/united-kingdom/regional-gdp",
					},
				],
				chart: yearlyChart(
					[
						{
							name: "GDP per person",
							color: BLUE,
							series: SERIES.gdpPerHead,
						},
					],
					{
						title: "The economy per person (GDP)",
						digits: 0,
						prefix: "£",
						ticks: [0, 10_000, 20_000, 30_000, 40_000, 50_000],
						years: [1960, 1980, 2000, 2020],
					},
				),
			},
			{
				id: "debt",
				latest: latestOf(SERIES.debt),
				summary: "range",
				note: "What the government and other public bodies owe, against everything the UK produces in a year. Leaves out publicly owned banks. The chart shows the end of each year.",
				source: ons(
					"/economy/governmentpublicsectorandtaxes/publicsectorfinance/timeseries/hf6x/pusf",
				),
				chart: yearlyChart(
					[{ name: "Debt", color: BLUE, series: SERIES.debt }],
					{
						title: "Government debt, as a share of GDP",
						digits: 1,
						suffix: "%",
						ticks: [0, 25, 50, 75, 100],
						years: [2000, 2010, 2020],
						yearName: endOf,
					},
				),
			},
		],
	},
	{
		id: "people",
		title: "People, health and crime",
		charts: [
			{
				id: "population",
				latest: {
					values: [SERIES.population.latest.value / 1e6],
					when: `in mid-${SERIES.population.latest.when}`,
				},
				summary: "change",
				note: "Everyone living in the UK in the middle of each year. The scale starts at 50 million, to show the shape of the rise.",
				source: ons(
					"/peoplepopulationandcommunity/populationandmigration/populationestimates/timeseries/ukpop/pop",
				),
				links: [
					{
						label: "Population by area",
						href: "/maps/united-kingdom/population",
					},
				],
				chart: yearlyChart(
					[
						{
							name: "Population",
							color: BLUE,
							series: SERIES.population,
						},
					],
					{
						title: "Population",
						digits: 1,
						suffix: "m",
						divide: 1e6,
						ticks: [50, 55, 60, 65, 70],
						years: [1980, 1990, 2000, 2010, 2020],
					},
				),
			},
			{
				id: "life-expectancy",
				latest: {
					values: lifeLatest.values,
					when: `in ${lifeLatest.name}`,
				},
				summary: "change",
				note: "How long a baby would live, on average, if death rates stayed as they were in those three years. The scale starts at 70.",
				source: { label: LIFE_TABLES.publisher, href: LIFE_TABLES.url },
				links: [
					{
						label: "See the finding",
						href: findingPath(LIFE_EXPECTANCY_FINDING),
					},
					{
						label: "Life expectancy by area",
						href: "/maps/united-kingdom/life-expectancy",
					},
				],
				chart: {
					...LIFE_EXPECTANCY_CHART,
					title: "Life expectancy at birth, in years",
				},
			},
			{
				id: "crime",
				latest: CRIME_LATEST,
				summary: "range",
				note: "Crimes recorded by the police in England and Wales, for every 1,000 people. Leaves out fraud and computer misuse. It also changes with how many crimes are reported and how police record them.",
				source: CRIME_SOURCE,
				links: [{ label: "Crime by area", href: "/topics/crime" }],
				chart: CRIME_CHART,
			},
		],
	},
];

/** One chart of the history page, for a page on its topic to show. */
export function historyChart(id: string): HistoryChart {
	const chart = HISTORY.flatMap(({ charts }) => charts).find(
		(chart) => chart.id === id,
	);
	if (!chart) throw new Error(`No history chart ${id}`);
	return chart;
}
