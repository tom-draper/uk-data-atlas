import Link from "next/link";
import { ChartLines } from "@/components/charts/LineChart";
import { Section } from "@/components/home/Section";
import { chartFigure } from "@/lib/charts/lineChart";
import { historyChart } from "@/lib/history/charts";

/** Each figure, and the part of the UK it covers if not all of it. */
const FIGURES: [id: string, label: string, covers?: string][] = [
	["inflation", "Inflation"],
	["bank-rate", "Interest rates"],
	["house-prices", "House price"],
	["pay", "Weekly pay", "Great Britain"],
	["unemployment", "Unemployment"],
	["population", "Population"],
	["gdp-per-head", "Economy per person"],
	["crime", "Crimes per 1,000 people", "England and Wales"],
];

/** The newest national figures, each over the line of how it got there. */
export function Glance() {
	return (
		<Section
			title="The UK at a glance"
			more={{ label: "See every chart", href: "/history" }}
		>
			<ul className="mt-7 grid grid-cols-2 gap-x-6 border-t-2 border-slate-900 sm:gap-x-10 lg:grid-cols-4">
				{FIGURES.map(([id, label, covers]) => {
					const { chart, latest } = historyChart(id);
					// The first series alone: pay before inflation is taken off.
					const line = {
						...chart,
						series: chart.series.slice(0, 1),
						ticks: [chart.ticks[0]!, chart.ticks.at(-1)!],
						event: undefined,
						band: undefined,
					};
					return (
						<li
							key={id}
							className="relative border-b border-slate-900/10 py-6"
						>
							<h3 className="text-[14px] font-medium text-slate-900">
								<Link
									href={`/history#${id}`}
									className="after:absolute after:inset-0 hover:underline"
								>
									{label}
								</Link>
							</h3>
							<p className="mt-1 text-[28px] leading-tight font-semibold tracking-tight text-slate-900 tabular-nums sm:text-[36px]">
								{chartFigure(latest.values[0]!, chart)}
							</p>
							<p className="mt-1 text-[13px] text-slate-500">
								{latest.when}
								{covers && `, ${covers}`}
							</p>
							<div className="relative mt-4 h-12">
								<ChartLines chart={line} />
							</div>
						</li>
					);
				})}
			</ul>
		</Section>
	);
}
