"use client";

import NoDataText from "@/components/charts/NoDataText";
import {
	BREXIT_LEAVE_COLOR,
	BREXIT_REMAIN_COLOR,
} from "@/lib/map/colorScale/datasetColors";
import { formatDatasetCoverage } from "@/lib/datasets/coverage";
import {
	ActiveViz,
	AggregatedBrexitData,
	Dataset,
	BrexitConstituencyDataset,
	SelectedArea,
} from "@lib/types";

import {
	ChartContentPlaceholder,
	useChartsLoading,
} from "@/components/charts/ChartLoadingPlaceholder";
import { CompareTick } from "@/components/charts/CompareMarker";
import { ChartCard } from "@/components/charts/ChartCard";
import {
	CONSTITUENCY_ESTIMATE_NOTE,
	isConstituencyEstimate,
} from "@/components/charts/ConstituencyEstimateIndicator";
import { useIsDark } from "@/lib/context/ThemeContext";
import {
	selectedAreaConstituencyRecord,
	type ConstituencyResolver,
} from "@/lib/areas/selectedAreaConstituency";

interface BrexitHanrettyEstimatesChartProps {
	activeDataset: Dataset | null;
	availableDatasets: Record<string, BrexitConstituencyDataset>;
	aggregatedData: Record<number, AggregatedBrexitData | null> | null;
	selectedArea: SelectedArea | null;
	comparedArea?: SelectedArea | null;
	codeMapper?: ConstituencyResolver;
	year: number;
	activeViz: ActiveViz;
	setActiveViz: (value: ActiveViz) => void;
}

export function resolveBrexitHanrettyStats(
	dataset: BrexitConstituencyDataset,
	aggregatedData: Record<number, AggregatedBrexitData | null> | null,
	selectedArea: SelectedArea | null,
	codeMapper?: ConstituencyResolver,
) {
	if (selectedArea === null) {
		const aggregate = aggregatedData?.[dataset.year];
		// For estimates, totalVotes counts constituencies with data.
		return aggregate && aggregate.totalVotes > 0
			? { pctLeave: aggregate.pctLeave, pctRemain: aggregate.pctRemain }
			: null;
	}
	const area = selectedAreaConstituencyRecord(
		dataset.data,
		selectedArea,
		codeMapper,
		dataset.boundaryYear,
	);
	return area
		? { pctLeave: area.pctLeave, pctRemain: 100 - area.pctLeave }
		: null;
}

export default function BrexitHanrettyEstimatesChart({
	activeDataset,
	availableDatasets,
	aggregatedData,
	selectedArea,
	comparedArea,
	codeMapper,
	year,
	activeViz,
	setActiveViz,
}: BrexitHanrettyEstimatesChartProps) {
	const chartsLoading = useChartsLoading();
	const isDark = useIsDark();
	const dataset = availableDatasets?.[year];

	const brexitStats = dataset
		? resolveBrexitHanrettyStats(
				dataset,
				aggregatedData,
				selectedArea,
				codeMapper,
			)
		: null;

	const compared =
		dataset && comparedArea
			? resolveBrexitHanrettyStats(
					dataset,
					aggregatedData,
					comparedArea,
					codeMapper,
				)
			: null;

	const isActive = !!(
		activeDataset?.type === "brexit-constituency" &&
		activeDataset.id === (dataset?.id ?? `brexitConstituency${year}`)
	);

	const pctLeave = brexitStats?.pctLeave ?? 0;
	const pctRemain = brexitStats?.pctRemain ?? 0;
	const hasData = brexitStats !== null;

	const result = hasData ? (pctLeave > pctRemain ? "leave" : "remain") : null;
	const accentColor =
		result === "leave"
			? BREXIT_LEAVE_COLOR
			: result === "remain"
				? BREXIT_REMAIN_COLOR
				: null;
	return (
		<ChartCard
			boundaries={dataset}
			coverage={formatDatasetCoverage(dataset)}
			heading={`Hanretty Estimates [${dataset?.year ?? year}]`}
			estimateNote={
				isConstituencyEstimate(selectedArea, hasData)
					? CONSTITUENCY_ESTIMATE_NOTE
					: undefined
			}
			accent={accentColor}
			isActive={isActive}
			minHeightClassName="min-h-[65px]"
			title="Hanretty, C. (2017). Areal interpolation and the UK's referendum on EU membership. Journal of Elections, Public Opinion and Parties, 27(4), 466–483. Published via House of Commons Library."
			onClick={() =>
				setActiveViz({
					datasetId: dataset?.id ?? `brexitConstituency${year}`,
					datasetType: "brexit-constituency",
					datasetYear: dataset?.year ?? year,
				})
			}
		>
			{!hasData ? (
				chartsLoading ? (
					<ChartContentPlaceholder className="h-5" />
				) : (
					<div
						className={`h-5 flex items-center justify-center text-xs ${isDark ? "text-gray-400" : "text-gray-400/80"}`}
					>
						<NoDataText />
					</div>
				)
			) : (
				<div className="relative">
					<div className="flex h-5 rounded overflow-hidden">
						<div
							style={{
								width: `${pctLeave.toFixed(1)}%`,
								backgroundColor: BREXIT_LEAVE_COLOR,
							}}
						>
							{pctLeave > 20 && (
								<span className="text-white text-[9px] font-bold px-0.5 leading-5 truncate block">
									Leave {pctLeave.toFixed(1)}%
								</span>
							)}
						</div>
						<div
							style={{
								width: `${pctRemain.toFixed(1)}%`,
								backgroundColor: BREXIT_REMAIN_COLOR,
							}}
						>
							{pctRemain > 20 && (
								<span className="text-white text-[9px] font-bold px-0.5 leading-5 truncate block">
									Remain {pctRemain.toFixed(1)}%
								</span>
							)}
						</div>
					</div>
					{compared && <CompareTick position={compared.pctLeave} />}
				</div>
			)}
		</ChartCard>
	);
}
