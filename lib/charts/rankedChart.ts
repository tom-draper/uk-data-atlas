import type { FigureFormat } from "@/lib/charts/lineChart";

/** One figure for each of many places, drawn from the highest to the lowest. */
export type RankedChartData = FigureFormat & {
	title: string;
	/** What one place is called, such as Council. */
	itemLabel: string;
	/** The highest first. */
	items: { name: string; value: number }[];
	/** The highest and the lowest, named on the chart in these colours. */
	marked: [Mark, Mark];
	average: { name: string; value: number };
	/** The value axis, from nothing. Its last tick may fall below the peak. */
	ticks: number[];
};

type Mark = { name: string; color: string };

/** The top of the chart: just over its highest figure. */
const peak = ({ items, ticks }: RankedChartData) =>
	Math.max(items[0]!.value, ticks.at(-1)!);

/** Where a value falls, as a percentage down the chart. */
export const rankedTop = (chart: RankedChartData, value: number) =>
	100 - (value / peak(chart)) * 100;

/** Where the figures cross the average, as a percentage across the chart. */
export const averageCrossing = ({ items, average }: RankedChartData) =>
	(items.filter(({ value }) => value > average.value).length / items.length) *
	100;

/** Every place's bar side by side as one SVG shape, in the given size. */
export function rankedPath(
	chart: RankedChartData,
	{ width, height } = { width: 100, height: 100 },
) {
	const across = width / chart.items.length;
	const steps = chart.items.map(
		({ value }, index) =>
			`V${((rankedTop(chart, value) * height) / 100).toFixed(1)}H${((index + 1) * across).toFixed(2)}`,
	);
	return `M0,${height}${steps.join("")}V${height}Z`;
}

/** The figures of the places named on the chart. */
export const markedItems = ({ items, marked }: RankedChartData) =>
	marked.map(({ name, color }) => {
		const index = items.findIndex((item) => item.name === name);
		if (index < 0) throw new Error(`No figure for ${name}`);
		return { ...items[index]!, color, index };
	});
