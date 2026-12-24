import { FigureTable } from "@/components/charts/LineChart";
import { RankedPlot } from "@/components/charts/RankedPlot";
import { chartFigure } from "@/lib/charts/lineChart";
import type { RankedChartData } from "@/lib/charts/rankedChart";

/** A titled chart, on the page itself and wider than the words around it. */
export function RankedChart({ chart }: { chart: RankedChartData }) {
	return (
		<figure className="xl:-mx-40">
			<figcaption className="text-[15px] font-semibold text-slate-900">
				{chart.title}
			</figcaption>
			<RankedPlot chart={chart} className="mt-16 h-72 sm:h-[26rem]" />
		</figure>
	);
}

/** Says what the chart can do, in the words for a mouse or for a finger. */
export function RankedChartHint({ chart }: { chart: RankedChartData }) {
	const any = `any ${chart.itemLabel.toLowerCase()}`;
	return (
		<>
			<span className="pointer-coarse:hidden">
				Point at the chart to read {any}.
			</span>
			<span className="hidden pointer-coarse:inline">
				Slide along the chart to read {any}.
			</span>
		</>
	);
}

/** Every figure in the chart, highest first. */
export function RankedChartTable({ chart }: { chart: RankedChartData }) {
	return (
		<FigureTable columns={[chart.itemLabel, "Figure"]}>
			{chart.items.map(({ name, value }) => (
				<tr key={name}>
					<th scope="row" className="font-normal text-slate-600">
						{name}
					</th>
					<td>{chartFigure(value, chart)}</td>
				</tr>
			))}
		</FigureTable>
	);
}
