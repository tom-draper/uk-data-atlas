import type { LineChartData } from "@/lib/charts/lineChart";

/**
 * Life expectancy at birth in the UK, from the ONS National Life Tables
 * published on 10 December 2026: the first year of each three-year period,
 * then men and women. Update the finding's words with the figures: they are
 * written for these ones.
 */
const ROWS: readonly (readonly [number, number, number])[] = [
	[1980, 70.81, 76.81],
	[1981, 71.06, 77.02],
	[1982, 71.34, 77.25],
	[1983, 71.54, 77.39],
	[1984, 71.73, 77.55],
	[1985, 71.91, 77.68],
	[1986, 72.15, 77.92],
	[1987, 72.41, 78.05],
	[1988, 72.61, 78.23],
	[1989, 72.86, 78.41],
	[1990, 73.16, 78.7],
	[1991, 73.36, 78.78],
	[1992, 73.67, 79.02],
	[1993, 73.83, 79.11],
	[1994, 74.08, 79.31],
	[1995, 74.24, 79.38],
	[1996, 74.49, 79.55],
	[1997, 74.73, 79.7],
	[1998, 75.01, 79.91],
	[1999, 75.32, 80.12],
	[2000, 75.61, 80.36],
	[2001, 75.85, 80.47],
	[2002, 76.15, 80.68],
	[2003, 76.5, 80.91],
	[2004, 76.87, 81.24],
	[2005, 77.14, 81.44],
	[2006, 77.38, 81.61],
	[2007, 77.68, 81.84],
	[2008, 78.01, 82.08],
	[2009, 78.41, 82.42],
	[2010, 78.7, 82.57],
	[2011, 78.9, 82.7],
	[2012, 79.05, 82.79],
	[2013, 79.07, 82.8],
	[2014, 79.13, 82.83],
	[2015, 79.13, 82.82],
	[2016, 79.18, 82.88],
	[2017, 79.29, 83.01],
	[2018, 78.95, 82.8],
	[2019, 78.72, 82.68],
	[2020, 78.58, 82.57],
	[2021, 78.83, 82.78],
	[2022, 79.15, 83.03],
	[2023, 79.35, 83.25],
];

export const LIFE_TABLES = {
	publisher: "Office for National Statistics",
	name: "National life tables: UK",
	url: "https://www.ons.gov.uk/peoplepopulationandcommunity/birthsdeathsandmarriages/lifeexpectancies/datasets/nationallifetablesunitedkingdomreferencetables",
	published: "10 December 2026",
};

const periodName = (start: number) => `${start} to ${start + 2}`;

export const LIFE_EXPECTANCY_CHART: LineChartData = {
	title: "Life expectancy at birth in the UK, in years",
	periodLabel: "Period",
	// Each three-year period sits at its middle year.
	points: ROWS.map(([start, men, women]) => ({
		at: start + 1,
		name: periodName(start),
		values: [women, men],
	})),
	series: [
		{ name: "Women", color: "#f47230" },
		{ name: "Men", color: "#257de0" },
	],
	digits: 1,
	ticks: [70, 75, 80, 85],
	years: [1981, 1990, 2000, 2010, 2024],
	event: { at: 2011, label: "Growth slows" },
	band: { from: 2019, to: 2021, label: "Pandemic" },
};
