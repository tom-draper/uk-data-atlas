import Link from "next/link";
import { ChartPlot } from "@/components/charts/ChartPlot";
import { homeColumn } from "@/components/home/Section";
import { historyChart } from "@/lib/history/charts";

export function ThenAndNow() {
	const { chart, source } = historyChart("rpi");
	return (
		<section className="border-t border-slate-900/[0.08] bg-page-deep py-14 sm:py-20">
			<div
				className={`${homeColumn} grid items-center gap-x-16 gap-y-10 lg:grid-cols-[360px_minmax(0,1fr)]`}
			>
				<div>
					<h2 className="text-[28px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[34px]">
						See how the UK has changed
					</h2>
					<p className="mt-3 text-[16px] leading-relaxed text-slate-600">
						Prices, pay, jobs, population and life expectancy over
						the decades, in charts you can explore.
					</p>
					<Link
						href="/history"
						className="mt-6 inline-flex items-center rounded-md bg-slate-900 px-4 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-slate-800"
					>
						Explore the history
					</Link>
				</div>
				<div>
					<h3 className="text-[16px] font-semibold text-slate-900">
						{chart.title}
					</h3>
					<ChartPlot chart={chart} className="mt-14 h-60 sm:h-80" />
					<p className="mt-4 text-[13.5px] text-slate-500">
						Source:{" "}
						<a href={source.href} className="link-underline">
							{source.label}
						</a>
					</p>
				</div>
			</div>
		</section>
	);
}
