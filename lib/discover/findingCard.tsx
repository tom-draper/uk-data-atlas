import { RankedFill } from "@/components/charts/RankedShape";
import { shareCard } from "@/lib/atlas/shareCard";
import {
	chartFigure,
	chartLabel,
	chartPaths,
	chartScale,
	type LineChartData,
	spreadLabels,
} from "@/lib/charts/lineChart";
import {
	markedItems,
	type RankedChartData,
	rankedPath,
	rankedTop,
} from "@/lib/charts/rankedChart";
import type { Finding } from "@/lib/discover/findings";

/** The room for the chart and the labels either side of it. */
const WIDTH = 1096;
const HEIGHT = 268;
const label = { position: "absolute", fontSize: 22, color: "#64748b" } as const;
const strong = { marginLeft: 8, fontWeight: 700, color: "#0f172a" } as const;

/** The image shown when a finding is shared: its title and its chart. */
export function findingCard({ title, chart }: Finding) {
	return shareCard({
		title,
		footer: `${chart.title}  ·  ukdataatlas.com`,
		picture: "items" in chart ? rankedPicture(chart) : linePicture(chart),
	});
}

function linePicture(chart: LineChartData) {
	const tick = (value: number) => chartLabel(value, { ...chart, digits: 0 });
	const last = chart.points.at(-1)!;
	const ends = chart.series.map(({ name }, index) => ({
		name,
		figure: chartLabel(last.values[index]!, chart),
	}));
	const left =
		Math.max(...chart.ticks.map((at) => tick(at).length)) * 13 + 18;
	const right =
		Math.max(
			...ends.map(({ name, figure }) => `${name} ${figure}`.length),
		) *
			16 +
		24;
	const plot = { width: WIDTH - left - right, height: HEIGHT };

	const { x, y } = chartScale(chart);
	const across = (at: number) => (x(at) * plot.width) / 100;
	const down = (value: number) => (y(value) * plot.height) / 100;
	const tops = spreadLabels(last.values.map(down), 34);
	// The event is named in the widest space its line passes through.
	const named = chart.event && [
		0,
		...chart.points
			.find(({ at }) => at === chart.event!.at)!
			.values.map(down)
			.sort((a, b) => a - b),
		plot.height,
	];
	const space = named
		?.slice(1)
		.map((to, index) => ({ from: named[index]!, to }))
		.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
	return (
		<div
			style={{
				display: "flex",
				position: "relative",
				width: plot.width,
				height: plot.height + 30,
				marginLeft: left,
			}}
		>
			<svg
				width={plot.width}
				height={plot.height}
				viewBox={`0 0 ${plot.width} ${plot.height}`}
			>
				{chart.band && (
					<rect
						x={across(chart.band.from)}
						width={across(chart.band.to) - across(chart.band.from)}
						y={0}
						height={plot.height}
						fill="#dcdfe3"
					/>
				)}
				{chart.ticks.map((at) => (
					<path
						key={at}
						d={`M0,${down(at)}H${plot.width}`}
						stroke="#d5d8dc"
						strokeWidth={1}
					/>
				))}
				{chart.event && (
					<path
						d={`M${across(chart.event.at)},0V${plot.height}`}
						stroke="#64748b"
						strokeWidth={2}
						strokeDasharray="6 6"
					/>
				)}
				{chartPaths(chart, plot).map(({ name, color, d }) => (
					<path
						key={name}
						d={d}
						fill="none"
						stroke={color}
						strokeWidth={6}
						strokeLinejoin="round"
						strokeLinecap="round"
					/>
				))}
			</svg>
			{chart.ticks.map((at) => (
				<div
					key={at}
					style={{ ...label, left: -left, top: down(at) - 14 }}
				>
					{tick(at)}
				</div>
			))}
			{chart.years.map((year) => (
				<div
					key={year}
					style={{
						...label,
						left: across(year) - 25,
						top: plot.height + 6,
					}}
				>
					{String(year)}
				</div>
			))}
			{chart.event && space && (
				<div
					style={{
						...label,
						left: across(chart.event.at) + 14,
						top: (space.from + space.to) / 2 - 14,
						color: "#334155",
					}}
				>
					{chart.event.label}
				</div>
			)}
			{ends.map(({ name, figure }, index) => (
				<div
					key={name}
					style={{
						position: "absolute",
						left: plot.width + 14,
						top: tops[index]! - 20,
						display: "flex",
						fontSize: 28,
						color: "#475569",
					}}
				>
					{name}
					<span style={strong}>{figure}</span>
				</div>
			))}
		</div>
	);
}

function rankedPicture(chart: RankedChartData) {
	// Shorter than a line chart, as its two places make for a longer title.
	const plot = { width: 1056, height: 204 };
	const down = (value: number) =>
		(rankedTop(chart, value) * plot.height) / 100;
	const [highest, lowest] = markedItems(chart);
	const average = down(chart.average.value);
	const labels = [
		{ ...highest!, left: 0, top: plot.height + 4 },
		{ ...chart.average, right: 0, top: average - 40 },
		{ ...lowest!, right: 0, top: plot.height + 4 },
	];
	return (
		<div
			style={{
				display: "flex",
				position: "relative",
				width: plot.width,
				height: plot.height + 30,
			}}
		>
			<svg
				width={plot.width}
				height={plot.height}
				viewBox={`0 0 ${plot.width} ${plot.height}`}
			>
				{/* Called, as the image maker allows no components in an SVG. */}
				{RankedFill({ id: "ranked", chart })}
				<path d={rankedPath(chart, plot)} fill="url(#ranked)" />
				<path
					d={`M0,${average}H${plot.width}`}
					stroke="#475569"
					strokeWidth={2}
					strokeDasharray="6 6"
				/>
			</svg>
			{labels.map(({ name, value, top, ...side }) => (
				<div
					key={name}
					style={{
						position: "absolute",
						top,
						...("left" in side
							? { left: side.left }
							: { right: side.right }),
						display: "flex",
						fontSize: 28,
						color: "#475569",
					}}
				>
					{name}
					<span style={strong}>{chartFigure(value, chart)}</span>
				</div>
			))}
		</div>
	);
}
