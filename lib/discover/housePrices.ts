import type { LineChartData } from "@/lib/charts/lineChart";

/**
 * The median price paid for an existing home in the year to each September,
 * from table 5a of the ONS workbook published on 26 March 2026: Kensington and
 * Chelsea, England and Wales together, then Burnley. Update the finding's
 * words with the figures: they are written for these ones.
 */
const ROWS: readonly (readonly [number, number, number, number])[] = [
	[2002, 385_000, 99_000, 29_950],
	[2003, 385_000, 121_500, 29_950],
	[2004, 450_000, 143_000, 36_000],
	[2005, 450_000, 153_000, 45_000],
	[2006, 499_950, 162_000, 61_000],
	[2007, 635_000, 173_000, 75_000],
	[2008, 665_000, 175_000, 80_000],
	[2009, 675_000, 165_000, 72_500],
	[2010, 750_000, 179_000, 74_700],
	[2011, 782_500, 176_946, 72_000],
	[2012, 875_000, 178_000, 74_000],
	[2013, 960_000, 180_000, 72_000],
	[2014, 1_150_000, 188_000, 77_000],
	[2015, 1_190_000, 199_950, 75_000],
	[2016, 1_125_000, 210_000, 81_000],
	[2017, 1_300_000, 219_000, 80_000],
	[2018, 1_300_000, 225_000, 85_000],
	[2019, 1_250_000, 227_000, 85_000],
	[2020, 1_250_000, 236_000, 92_000],
	[2021, 1_225_000, 275_000, 110_750],
	[2022, 1_430_000, 270_000, 115_000],
	[2023, 1_293_000, 280_000, 107_250],
	[2024, 1_250_000, 280_000, 115_000],
	[2025, 1_130_000, 290_000, 125_000],
];

export const PRICES_AND_EARNINGS = {
	publisher: "Office for National Statistics",
	name: "House price to residence-based earnings ratio",
	url: "https://www.ons.gov.uk/peoplepopulationandcommunity/housing/datasets/ratioofhousepricetoresidencebasedearningslowerquartileandmedian",
	published: "26 March 2026",
};

export const HOUSE_PRICE_GAP_CHART: LineChartData = {
	title: "Typical price paid for an existing home, year to September",
	periodLabel: "Year",
	points: ROWS.map(([year, ...values]) => ({
		at: year,
		name: String(year),
		values,
	})),
	series: [
		{ name: "Kensington", color: "#f47230" },
		{ name: "Average", color: "#7d8594" },
		{ name: "Burnley", color: "#257de0" },
	],
	digits: 0,
	prefix: "£",
	ticks: [0, 500_000, 1_000_000, 1_500_000],
	years: [2002, 2010, 2017, 2025],
	event: { at: 2017, label: "16 times Burnley" },
};
