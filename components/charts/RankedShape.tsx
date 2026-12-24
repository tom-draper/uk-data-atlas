import {
	averageCrossing,
	type RankedChartData,
	rankedPath,
	rankedTop,
} from "@/lib/charts/rankedChart";

/** From the highest place's colour to the lowest's, neutral at the average. */
export function RankedFill({
	id,
	chart,
}: {
	id: string;
	chart: RankedChartData;
}) {
	const [highest, lowest] = chart.marked;
	return (
		<defs>
			<linearGradient id={id}>
				<stop offset="0" stopColor={highest.color} />
				<stop
					offset={averageCrossing(chart) / 100}
					stopColor={NEUTRAL}
				/>
				<stop offset="1" stopColor={lowest.color} />
			</linearGradient>
		</defs>
	);
}

const NEUTRAL = "#b9bec7";

/** The chart's shape alone, stretched to fill whatever holds it. */
export function RankedShape({ chart }: { chart: RankedChartData }) {
	const id = `ranked-${chart.marked[0].name.toLowerCase().replaceAll(" ", "-")}`;
	const average = rankedTop(chart, chart.average.value);
	return (
		<svg
			viewBox="0 0 100 100"
			preserveAspectRatio="none"
			className="absolute inset-0 h-full w-full overflow-visible"
			aria-hidden
		>
			<RankedFill id={id} chart={chart} />
			<path d={rankedPath(chart)} fill={`url(#${id})`} />
			<line
				x1={0}
				x2={100}
				y1={average}
				y2={average}
				className="stroke-slate-600"
				strokeWidth={1}
				strokeDasharray="3 3"
				vectorEffect="non-scaling-stroke"
			/>
		</svg>
	);
}
