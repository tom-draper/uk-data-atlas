/** A line chart of a few series over the years. */
export type LineChartData = {
	title: string;
	/** What the table calls its first column. */
	periodLabel: string;
	points: { at: number; name: string; values: number[] }[];
	/** In the order of each point's values, the highest line first. */
	series: { name: string; color: string }[];
	digits: number;
	/** Written before and after each figure, such as £ and %. */
	prefix?: string;
	suffix?: string;
	/** The value axis, lowest first. Its ends are the chart's ends. */
	ticks: number[];
	years: number[];
	/** A moment to mark on the chart. */
	event?: { at: number; label: string };
	band?: { from: number; to: number; label: string };
};

// Rounded as published: toFixed alone would take 79.35 down to 79.3.
export const roundedFigure = (value: number, digits: number) =>
	(Math.round(value * 10 ** digits) / 10 ** digits).toFixed(digits);

export type FigureFormat = Pick<LineChartData, "digits" | "prefix" | "suffix">;

/** A figure as the chart's text writes it, such as £1,250 or 4.5%. */
export function chartFigure(
	value: number,
	{ digits, prefix = "", suffix = "" }: FigureFormat,
) {
	const [whole, decimals] = roundedFigure(Math.abs(value), digits).split(".");
	const grouped = Number(whole).toLocaleString("en-GB");
	return `${value < 0 ? "-" : ""}${prefix}${grouped}${decimals ? `.${decimals}` : ""}${suffix}`;
}

/** How far a figure moved, between the two figures as they are written. */
export function chartChange(from: number, to: number, format: FigureFormat) {
	const [before, after] = [from, to].map((value) =>
		Number(roundedFigure(value, format.digits)),
	) as [number, number];
	const change = after - before;
	const sign = change > 0 ? "+" : "";
	if (format.suffix === "%") {
		return `${sign}${chartFigure(change, { digits: format.digits })} points`;
	}
	const share = before > 0 ? Math.round((change / before) * 100) : 0;
	const percent = share ? ` (${sign}${share.toLocaleString("en-GB")}%)` : "";
	return `${sign}${chartFigure(change, format)}${percent}`;
}

/** The same figure for the chart's edges, with long ones as 12.3k or 1.18m. */
export function chartLabel(value: number, format: FigureFormat) {
	if (Math.abs(value) < 10_000) return chartFigure(value, format);
	if (Math.abs(value) >= 999_500)
		return `${format.prefix ?? ""}${Math.round(value / 10_000) / 100}m${format.suffix ?? ""}`;
	const thousands = Math.round(value / 100) / 10;
	return `${format.prefix ?? ""}${thousands >= 100 ? Math.round(thousands) : thousands}k${format.suffix ?? ""}`;
}

/** Where the chart's values fall, as percentages across and down. */
export function chartScale({ points, ticks }: LineChartData) {
	const [x0, x1] = [points[0]!.at, points.at(-1)!.at];
	const [y0, y1] = [ticks[0]!, ticks.at(-1)!];
	return {
		x: (at: number) => ((at - x0) / (x1 - x0)) * 100,
		y: (value: number) => 100 - ((value - y0) / (y1 - y0)) * 100,
	};
}

/** Moves labels that would overlap apart, as percentages down the chart. */
export function spreadLabels(tops: number[], gap: number) {
	const order = tops
		.map((_, index) => index)
		.sort((a, b) => tops[a]! - tops[b]!);
	const placed = [...tops];
	order.slice(1).forEach((index, before) => {
		const above = order[before]!;
		const short = gap - (placed[index]! - placed[above]!);
		if (short <= 0) return;
		placed[above]! -= short / 2;
		placed[index]! += short / 2;
	});
	return placed;
}

/** Each series as an SVG path, in a drawing of the given size. */
export function chartPaths(
	chart: LineChartData,
	{ width, height } = { width: 100, height: 100 },
) {
	const { x, y } = chartScale(chart);
	return chart.series.map(({ name, color }, index) => ({
		name,
		color,
		d: chart.points
			.map(
				({ at, values }, point) =>
					`${point === 0 ? "M" : "L"}${((x(at) * width) / 100).toFixed(2)},${((y(values[index]!) * height) / 100).toFixed(2)}`,
			)
			.join(""),
	}));
}
