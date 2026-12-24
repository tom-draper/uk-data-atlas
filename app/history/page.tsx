import type { Metadata } from "next";
import { ChartHint } from "@/components/charts/ChartPlot";
import { Eyebrow, Sheet } from "@/components/docs/Page";
import { HistoryCard } from "@/components/history/HistoryCard";
import Navigation from "@/components/navigation/Navigation";
import { HISTORY } from "@/lib/history/charts";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	subject: "The UK over the years",
	description:
		"Inflation, interest rates, house prices, council tax, pay, unemployment, GDP, debt, population, life expectancy and crime in the UK, charted over the decades from official figures.",
	path: "/history",
});

export default function HistoryPage() {
	return (
		<div className="min-h-screen bg-page text-slate-700">
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<div className="max-w-[760px]">
						<Eyebrow>History</Eyebrow>
						<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
							The UK over the years
						</h1>
						<p className="mt-4 text-[17px] leading-[1.7] text-slate-600">
							What has happened to prices, pay, the economy and
							the people living here, from official figures.{" "}
							<ChartHint />
						</p>
					</div>
					<nav
						aria-label="On this page"
						className="mt-5 flex flex-wrap gap-2 text-[14px]"
					>
						{HISTORY.map(({ id, title }) => (
							<a
								key={id}
								href={`#${id}`}
								className="rounded-full border border-slate-900/10 bg-white/60 px-3.5 py-1.5 text-slate-700 hover:bg-white hover:text-slate-900"
							>
								{title}
							</a>
						))}
					</nav>
					{HISTORY.map(({ id, title, charts }) => (
						<section
							key={id}
							aria-labelledby={id}
							className="mt-16"
						>
							<h2
								id={id}
								className="mb-4 scroll-mt-6 text-[24px] font-semibold tracking-tight text-slate-900"
							>
								{title}
							</h2>
							<div className="space-y-16 lg:space-y-14">
								{charts.map((chart) => (
									<HistoryCard key={chart.id} {...chart} />
								))}
							</div>
						</section>
					))}
				</Sheet>
			</main>
		</div>
	);
}
