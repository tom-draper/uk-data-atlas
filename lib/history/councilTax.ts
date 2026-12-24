import type { LineChartData } from "@/lib/charts/lineChart";

/**
 * The average Band D council tax bill in England, parish, police, fire and
 * social care charges included, from Table 5 of the MHCLG live table of Band D
 * figures published in March 2026. Years from April, from 1993.
 */
const FROM = 1993;
const BILLS = [
	568, 580, 609, 646, 688, 747, 798, 847, 901, 976, 1102, 1167, 1214, 1268,
	1321, 1373, 1414, 1439, 1439, 1444, 1456, 1468, 1484, 1530, 1591, 1671,
	1750, 1818, 1898, 1966, 2065, 2171, 2280, 2392,
];

/** The year from April, such as "2026-27". */
const billYear = (from: number) =>
	`${from}-${String((from + 1) % 100).padStart(2, "0")}`;

export const COUNCIL_TAX_LATEST = {
	values: [BILLS.at(-1)!],
	when: `in ${billYear(FROM + BILLS.length - 1)}`,
};

export const COUNCIL_TAX_SOURCE = {
	label: "Ministry of Housing, Communities and Local Government",
	href: "https://www.gov.uk/government/statistical-data-sets/live-tables-on-council-tax",
};

export const COUNCIL_TAX_CHART: LineChartData = {
	title: "Council tax in England (Band D)",
	digits: 0,
	prefix: "£",
	ticks: [0, 500, 1000, 1500, 2000, 2500],
	years: [2000, 2010, 2020],
	periodLabel: "Year from April",
	points: BILLS.map((bill, index) => ({
		at: FROM + index,
		name: billYear(FROM + index),
		values: [bill],
	})),
	series: [{ name: "Band D bill", color: "#257de0" }],
};
