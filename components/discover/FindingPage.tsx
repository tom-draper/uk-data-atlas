import type { ReactNode } from "react";
import { ChartHint } from "@/components/charts/ChartPlot";
import { LineChart, LineChartTable } from "@/components/charts/LineChart";
import {
	RankedChart,
	RankedChartHint,
	RankedChartTable,
} from "@/components/charts/RankedChart";
import { Breadcrumbs, Sheet } from "@/components/docs/Page";
import Navigation from "@/components/navigation/Navigation";
import { JsonLd } from "@/lib/atlas/structuredData";
import {
	chartFigure,
	chartLabel,
	type LineChartData,
} from "@/lib/charts/lineChart";
import { markedItems, type RankedChartData } from "@/lib/charts/rankedChart";
import {
	type Finding,
	findingDate,
	findingPath,
} from "@/lib/discover/findings";
import { SITE_NAME, SITE_URL } from "@/lib/site";

function SectionHeading({ children }: { children: ReactNode }) {
	return (
		<h2 className="mt-10 mb-3 text-[20px] font-semibold tracking-tight text-slate-900">
			{children}
		</h2>
	);
}

type KeyRow = { name: string; color?: string; figures: string[] };

/** The figures that matter most, side by side. */
function KeyFigures({ columns, rows }: { columns: string[]; rows: KeyRow[] }) {
	// One row is named by the chart's title already.
	const named = rows.length > 1;
	return (
		<table className="mt-8 w-full table-fixed text-left tabular-nums">
			<thead>
				<tr className="align-bottom text-[13px] text-slate-500 sm:text-[14px]">
					{named && <td className="w-[25%] sm:w-[22%]" />}
					{columns.map((name) => (
						<th
							key={name}
							scope="col"
							className="pr-2 pb-1 font-normal"
						>
							{name}
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{rows.map(({ name, color, figures }) => (
					<tr key={name} className="border-t border-slate-900/[0.08]">
						{named && (
							<th
								scope="row"
								className="py-2.5 text-[13px] font-medium text-slate-600 sm:text-[14px]"
							>
								<span
									className="mr-2 inline-block h-[3px] w-3 rounded-full align-middle max-sm:hidden"
									style={{ background: color }}
									aria-hidden
								/>
								{name}
							</th>
						)}
						{figures.map((figure, index) => (
							<td
								key={columns[index]}
								className="py-0.5 text-[24px] font-semibold tracking-tight text-slate-900 sm:text-[32px]"
							>
								{figure}
							</td>
						))}
					</tr>
				))}
			</tbody>
		</table>
	);
}

function LineKeyFigures({
	chart,
	periods,
}: {
	chart: LineChartData;
	periods: readonly string[];
}) {
	const points = periods.map((name) => {
		const point = chart.points.find((point) => point.name === name);
		if (!point) throw new Error(`No figures for ${name}`);
		return point;
	});
	return (
		<KeyFigures
			columns={points.map(({ name }) => name)}
			rows={chart.series.map(({ name, color }, index) => ({
				name,
				color,
				figures: points.map(({ values }) =>
					chartLabel(values[index]!, chart),
				),
			}))}
		/>
	);
}

function RankedKeyFigures({ chart }: { chart: RankedChartData }) {
	const [highest, lowest] = markedItems(chart);
	const places = [highest!, chart.average, lowest!];
	return (
		<KeyFigures
			columns={places.map(({ name }) => name)}
			rows={[
				{
					name: chart.title,
					figures: places.map(({ value }) =>
						chartFigure(value, chart),
					),
				},
			]}
		/>
	);
}

/** A Discover page: the title, the chart, the key figures and what they mean. The
 * children are the ways to look up the same figure for an area. */
export function FindingPage({
	finding,
	source,
	children,
}: {
	finding: Finding;
	source: ReactNode;
	children: ReactNode;
}) {
	const url = `${SITE_URL}${findingPath(finding)}`;
	const { chart, keyPeriods = [] } = finding;
	const parts =
		"items" in chart
			? {
					chart: <RankedChart chart={chart} />,
					hint: <RankedChartHint chart={chart} />,
					keyFigures: <RankedKeyFigures chart={chart} />,
					table: <RankedChartTable chart={chart} />,
				}
			: {
					chart: <LineChart chart={chart} />,
					hint: <ChartHint />,
					keyFigures: (
						<LineKeyFigures chart={chart} periods={keyPeriods} />
					),
					table: <LineChartTable chart={chart} />,
				};
	return (
		<div className="min-h-screen bg-page text-slate-700">
			<JsonLd
				data={{
					"@context": "https://schema.org",
					"@type": "Article",
					headline: finding.title,
					description: finding.standfirst,
					datePublished: finding.published,
					image: `${url}/opengraph-image`,
					mainEntityOfPage: url,
					author: { "@type": "Organization", name: SITE_NAME },
					publisher: { "@type": "Organization", name: SITE_NAME },
				}}
			/>
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<article className="mx-auto max-w-[760px]">
						<Breadcrumbs
							trail={[
								{ label: "Discover", href: "/discover" },
								{ label: finding.topic },
							]}
						/>
						<h1 className="text-[34px] leading-[1.1] font-semibold tracking-tight text-balance text-slate-900 sm:text-[46px]">
							{finding.title}
						</h1>
						<p className="mt-4 text-[18px] leading-[1.55] text-slate-600 sm:text-[20px]">
							{finding.standfirst}
						</p>
						<div className="mt-6">{parts.chart}</div>
						<p className="mt-2.5 text-[13px] text-slate-500">
							{parts.hint} {source}
						</p>
						{parts.keyFigures}
						<SectionHeading>What it means</SectionHeading>
						<dl className="space-y-3 text-[16px] leading-relaxed">
							{finding.meanings.map(({ term, meaning }) => (
								<div key={term}>
									<dt className="font-semibold text-slate-900">
										{term}
									</dt>
									<dd>{meaning}</dd>
								</div>
							))}
						</dl>
						<SectionHeading>
							How does your area compare?
						</SectionHeading>
						{children}
						<div className="mt-10 border-t border-slate-900/[0.08] pt-5">
							{parts.table}
							<p className="mt-4 text-[13px] text-slate-500">
								Published{" "}
								<time dateTime={finding.published}>
									{findingDate(finding)}
								</time>
							</p>
						</div>
					</article>
				</Sheet>
			</main>
		</div>
	);
}
