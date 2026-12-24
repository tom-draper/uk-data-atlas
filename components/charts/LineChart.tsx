import type { ReactNode } from "react";
import { ChartPlot } from "@/components/charts/ChartPlot";
import {
	chartFigure,
	chartPaths,
	chartScale,
	type LineChartData,
} from "@/lib/charts/lineChart";

/** The chart's lines alone, stretched to fill whatever holds them. */
export function ChartLines({ chart }: { chart: LineChartData }) {
	const { x, y } = chartScale(chart);
	return (
		<svg
			viewBox="0 0 100 100"
			preserveAspectRatio="none"
			className="absolute inset-0 h-full w-full overflow-visible"
			aria-hidden
		>
			{chart.band && (
				<rect
					x={x(chart.band.from)}
					width={x(chart.band.to) - x(chart.band.from)}
					y={0}
					height={100}
					className="fill-slate-400/20"
				/>
			)}
			{chart.ticks.map((tick) => (
				<line
					key={tick}
					x1={0}
					x2={100}
					y1={y(tick)}
					y2={y(tick)}
					className="stroke-slate-900/[0.08]"
					strokeWidth={1}
					vectorEffect="non-scaling-stroke"
				/>
			))}
			{chart.event && (
				<line
					x1={x(chart.event.at)}
					x2={x(chart.event.at)}
					y1={0}
					y2={100}
					className="stroke-slate-500"
					strokeWidth={1}
					strokeDasharray="3 3"
					vectorEffect="non-scaling-stroke"
				/>
			)}
			{chartPaths(chart).map(({ name, color, d }) => (
				<path
					key={name}
					d={d}
					fill="none"
					stroke={color}
					strokeWidth={2.5}
					strokeLinecap="round"
					strokeLinejoin="round"
					vectorEffect="non-scaling-stroke"
				/>
			))}
		</svg>
	);
}

/** A titled chart, on the page itself and wider than the words around it. */
export function LineChart({ chart }: { chart: LineChartData }) {
	return (
		<figure className="xl:-mx-40">
			<figcaption className="text-[15px] font-semibold text-slate-900">
				{chart.title}
			</figcaption>
			<ChartPlot chart={chart} className="mt-14 h-72 sm:h-[26rem]" />
		</figure>
	);
}

/** A chart's figures behind a line that opens them. Its cells are the rows. */
export function FigureTable({
	columns,
	children,
}: {
	columns: string[];
	children: ReactNode;
}) {
	return (
		<details className="text-[14px]">
			<summary className="cursor-pointer text-slate-600 hover:text-slate-900">
				Every figure in the chart
			</summary>
			<div className="mt-3 max-h-96 overflow-y-auto">
				<table className="w-full text-right tabular-nums [&_td]:pr-4 [&_td]:py-1.5 [&_th]:pr-4 [&_th]:py-1.5 [&_tr>:first-child]:text-left">
					<thead>
						<tr className="border-b border-slate-900/[0.07] text-[12.5px] text-slate-500">
							{columns.map((name) => (
								<th key={name} className="font-semibold">
									{name}
								</th>
							))}
						</tr>
					</thead>
					<tbody className="divide-y divide-slate-900/[0.05] text-slate-900">
						{children}
					</tbody>
				</table>
			</div>
		</details>
	);
}

/** Every figure in the chart, newest first. */
export function LineChartTable({ chart }: { chart: LineChartData }) {
	return (
		<FigureTable
			columns={[
				chart.periodLabel,
				...chart.series.map(({ name }) => name),
			]}
		>
			{chart.points.toReversed().map((point) => (
				<tr key={point.name}>
					<th scope="row" className="font-normal text-slate-600">
						{point.name}
					</th>
					{point.values.map((value, index) => (
						<td key={chart.series[index]!.name}>
							{chartFigure(value, chart)}
						</td>
					))}
				</tr>
			))}
		</FigureTable>
	);
}
