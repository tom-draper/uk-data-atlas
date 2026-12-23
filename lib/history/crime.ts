import type { LineChartData } from "@/lib/charts/lineChart";

/**
 * Crimes recorded by the police per 1,000 people in England and Wales, fraud
 * and computer misuse left out, from Table A7 of the ONS appendix tables for
 * the year to June 2026. Years to March, from 2003.
 */
const FROM = 2003;
const RATES = [
	110.6, 111.1, 103.6, 102.1, 99.3, 90.5, 85.1, 77.8, 73.8, 70.1, 63.3, 62.0,
	62.7, 67.9, 74.7, 83.8, 89.7, 90.0, 77.8, 89.7, 93.5, 89.8, 87.2, 84.7,
];

export const CRIME_LATEST = {
	values: [84.6],
	when: "in the year to June 2026",
};

export const CRIME_SOURCE = {
	label: "Office for National Statistics",
	href: "https://www.ons.gov.uk/peoplepopulationandcommunity/crimeandjustice/datasets/crimeinenglandandwalesappendixtables",
};

export const CRIME_CHART: LineChartData = {
	title: "Recorded crime per 1,000 people",
	digits: 1,
	ticks: [0, 30, 60, 90, 120],
	years: [2005, 2010, 2015, 2020, 2025],
	periodLabel: "Year",
	points: RATES.map((rate, index) => ({
		at: FROM + index,
		name: `Year to March ${FROM + index}`,
		values: [rate],
	})),
	series: [{ name: "Recorded crime", color: "#257de0" }],
};
