import Link from "next/link";
import { ChartPlot } from "@/components/charts/ChartPlot";
import { LineChartTable } from "@/components/charts/LineChart";
import { chartFigure, type LineChartData } from "@/lib/charts/lineChart";
import type { HistoryChart } from "@/lib/history/charts";

/** Period names as they read inside a sentence. */
const inside = (name: string) =>
	name.replace(/^(End|Year) /, (word) => word.toLowerCase());

function range(chart: LineChartData) {
	const ordered = chart.points.toSorted(
		(a, b) => a.values[0]! - b.values[0]!,
	);
	const [low, high] = [ordered[0]!, ordered.at(-1)!];
	const figure = (point: typeof low) =>
		`${chartFigure(point.values[0]!, chart)} (${inside(point.name)})`;
	return `Highest ${figure(high)}, lowest ${figure(low)}.`;
}

function change(chart: LineChartData) {
	const [first, last] = [chart.points[0]!, chart.points.at(-1)!];
	return chart.series
		.map(
			({ name }, index) =>
				`${name}: ${chartFigure(first.values[index]!, chart)} in ${first.name}, ${chartFigure(last.values[index]!, chart)} in ${last.name}.`,
		)
		.join(" ");
}

/**
 * One figure over the years: the newest and what it means, beside its chart.
 * Its title is a link to itself, unless it is the one chart of a page.
 */
export function HistoryCard({
	id,
	latest,
	summary,
	note,
	source,
	links = [],
	chart,
	alone = false,
}: HistoryChart & { alone?: boolean }) {
	const Heading = alone ? "h2" : "h3";
	const { series } = chart;
	return (
		<article className="grid gap-x-12 lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
			<div>
				<Heading
					id={id}
					className="scroll-mt-6 text-[20px] font-semibold tracking-tight text-slate-900"
				>
					{alone ? (
						chart.title
					) : (
						<a href={`#${id}`} className="hover:underline">
							{chart.title}
						</a>
					)}
				</Heading>
				<p className="mt-1 flex flex-wrap items-baseline gap-x-4 text-[14px] text-slate-500">
					{series.map(({ name }, index) => (
						<span key={name}>
							{series.length > 1 && `${name} `}
							<strong className="text-[38px] leading-tight font-semibold tracking-tight text-slate-900 tabular-nums">
								{chartFigure(latest.values[index]!, chart)}
							</strong>
						</span>
					))}
					{latest.when}
				</p>
			</div>
			<div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
				<ChartPlot chart={chart} className="mt-14 h-60 sm:h-88" />
			</div>
			<div className="mt-4 lg:mt-3">
				<p className="text-[14.5px] leading-relaxed text-slate-900">
					{summary === "range" ? range(chart) : change(chart)}
				</p>
				<p className="mt-1.5 text-[14.5px] leading-relaxed text-slate-600">
					{note}
				</p>
				<p className="mt-3 mb-4 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px]">
					{links.map(({ label, href }) => (
						<Link
							key={href}
							href={href}
							className="font-medium text-slate-900 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-900"
						>
							{label}
						</Link>
					))}
					<span className="text-slate-500">
						Source:{" "}
						<a
							href={source.href}
							className="underline decoration-slate-300 underline-offset-2 hover:decoration-slate-500"
						>
							{source.label}
						</a>
					</span>
				</p>
				<LineChartTable chart={chart} />
			</div>
		</article>
	);
}
