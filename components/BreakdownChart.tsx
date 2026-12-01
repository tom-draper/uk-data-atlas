"use client";

import type { ActiveViz, Dataset, SelectedArea } from "@lib/types";
import {
	ChartContentPlaceholder,
	useChartsLoading,
} from "@/components/charts/ChartLoadingPlaceholder";
import { ChartCard } from "@/components/charts/ChartCard";
import {
	isLocalAuthorityEstimate,
	LOCAL_AUTHORITY_ESTIMATE_NOTE,
} from "@/components/charts/LocalAuthorityEstimateIndicator";
import { useIsDark } from "@/lib/context/ThemeContext";
import { BreakdownBars } from "@/components/measures/BreakdownBars";
import {
	selectedAreaLadCode,
	type LadResolver,
} from "@/lib/areas/selectedAreaLad";

type Breakdown<K extends string> = Record<K, number> & { total: number };

/** A local authority dataset whose areas each split a total into categories. */
interface BreakdownDataset<K extends string> {
	id: string;
	type: ActiveViz["datasetType"];
	year: number;
	boundaryType: string;
	boundaryYear: number;
	data: Record<string, { breakdown: Breakdown<K> }>;
}

export interface BreakdownChartProps<K extends string> {
	activeDataset: Dataset | null;
	availableDatasets: Record<string, BreakdownDataset<K>>;
	aggregatedData: Record<number, { breakdown: Breakdown<K> }> | null;
	selectedArea: SelectedArea | null;
	year: number;
	codeMapper?: LadResolver;
	setActiveViz: (value: ActiveViz) => void;
}

/** What a breakdown chart shows, beside the data its card is handed. */
export interface BreakdownChartConfig<K extends string> {
	datasetType: ActiveViz["datasetType"];
	heading: string;
	coverage: string;
	source: string;
	categories: readonly { key: K; label: string }[];
	colors: Record<K, string>;
	accent: K;
}

function computeBreakdown<K extends string>(
	dataset: BreakdownDataset<K>,
	aggregatedData: Record<number, { breakdown: Breakdown<K> }> | null,
	selectedArea: SelectedArea | null,
	codeMapper: LadResolver | undefined,
	year: number,
	chartsLoading: boolean,
) {
	if (chartsLoading) return null;

	if (selectedArea === null) return aggregatedData?.[year]?.breakdown ?? null;

	const ladCode = selectedAreaLadCode(selectedArea, codeMapper);
	return ladCode ? (dataset.data[ladCode]?.breakdown ?? null) : null;
}

export function BreakdownChart<K extends string>({
	config,
	activeDataset,
	availableDatasets,
	aggregatedData,
	selectedArea,
	codeMapper,
	year,
	setActiveViz,
}: BreakdownChartProps<K> & { config: BreakdownChartConfig<K> }) {
	const chartsLoading = useChartsLoading();
	const isDark = useIsDark();
	const dataset = availableDatasets?.[year];
	const isActive =
		activeDataset?.type === config.datasetType &&
		activeDataset.id === dataset?.id;

	const breakdown = dataset
		? computeBreakdown(
				dataset,
				aggregatedData,
				selectedArea,
				codeMapper,
				year,
				chartsLoading,
			)
		: null;

	const hasData = breakdown !== null && breakdown.total > 0;
	const heightClass = isActive ? "min-h-[150px]" : "min-h-[65px]";

	if (!dataset) return null;

	const bars = hasData
		? config.categories.map(({ key, label }) => ({
				key,
				label,
				color: config.colors[key],
				count: breakdown[key],
				pct: (breakdown[key] / breakdown.total) * 100,
			}))
		: [];

	return (
		<ChartCard
			boundaries={dataset}
			coverage={config.coverage}
			heading={`${config.heading} [${dataset.year}]`}
			estimateNote={
				isLocalAuthorityEstimate(selectedArea, hasData)
					? LOCAL_AUTHORITY_ESTIMATE_NOTE
					: undefined
			}
			accent={hasData ? config.colors[config.accent] : null}
			isActive={isActive}
			minHeightClassName={`transition-[min-height] duration-300 ease-in-out ${heightClass} block w-full text-left`}
			title={config.source}
			onClick={() =>
				setActiveViz({
					datasetId: dataset.id,
					datasetType: dataset.type,
					datasetYear: dataset.year,
				})
			}
		>
			{!hasData ? (
				<div className="flex-1">
					{chartsLoading ? (
						<ChartContentPlaceholder className="h-full" />
					) : (
						<div
							className={`text-xs pt-0.5 text-center ${isDark ? "text-gray-400" : "text-gray-400/80"}`}
						>
							No data available
						</div>
					)}
				</div>
			) : (
				<BreakdownBars bars={bars} isActive={isActive} />
			)}
		</ChartCard>
	);
}
