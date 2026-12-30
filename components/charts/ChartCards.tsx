"use client";

import { useMemo } from "react";
import { CHART_DATASET_DEFINITIONS } from "@/lib/datasets";
import {
	compareChartsByTopic,
	themeOfChart,
} from "@/lib/datasets/chartSections";
import { getChartDefinitions } from "@/lib/datasets/types";
import { getChartPresentation } from "@/lib/datasets/generatedCharts";
import { aggregateDataset } from "@/lib/datasets/aggregation/aggregateDataset";
import type { CodeMapper } from "@/lib/data/boundaries/codeMapper";
import type { DatasetAggregator } from "@/lib/datasets/aggregation";
import type { ActiveViz, Dataset, Datasets, SelectedArea } from "@/lib/types";
import type {
	BoundaryData,
	DatasetTheme,
	DatasetTopic,
} from "@uk-data-atlas/datasets";
import type { ChartKey } from "@/lib/context/ChartVisibilityContext";
import type { ChartComponentProps } from "./chartComponentTypes";
import { ViewportGatedChart } from "./ViewportGatedChart";
import { selectedAreaForChart } from "@/lib/areas/selectedAreaLad";

export interface ChartCardsProps {
	theme: DatasetTheme;
	/** Only cards of this topic, for a section that splits its theme. */
	topic?: DatasetTopic;
	visibility: Record<ChartKey, boolean>;
	activeDataset: Dataset | null;
	datasets: Datasets;
	selectedArea: SelectedArea | null;
	comparedArea?: SelectedArea | null;
	codeMapper?: CodeMapper;
	activeViz: ActiveViz;
	setActiveViz: (value: ActiveViz) => void;
	aggregator: DatasetAggregator | null;
	boundaryData: BoundaryData;
	location: string | null;
}

export function hasVisibleChart(
	theme: DatasetTheme,
	visibility: Record<ChartKey, boolean>,
	topic?: DatasetTopic,
) {
	return getVisibleChartDefinitions(theme, visibility, topic).length > 0;
}

type AvailableDatasets = Datasets[keyof Datasets];

/**
 * A type's datasets with the active one swapped in where the boundary scale
 * has moved it onto other boundaries, so a card reads the hovered area from
 * the records the map draws. Aggregates keep reading the published records.
 */
export function withActiveBoundaries(
	available: AvailableDatasets,
	activeDataset: Dataset | null,
): AvailableDatasets {
	if (!available || !activeDataset) return available;
	const entries = Object.entries(available) as [string, Dataset][];
	const match = entries.find(
		([, dataset]) =>
			dataset?.type === activeDataset.type &&
			dataset.id === activeDataset.id,
	);
	const boundaryOf = (dataset: Dataset) =>
		"boundaryType" in dataset ? dataset.boundaryType : undefined;
	if (!match || boundaryOf(match[1]) === boundaryOf(activeDataset))
		return available;
	return { ...available, [match[0]]: activeDataset } as AvailableDatasets;
}

export function getVisibleChartDefinitions(
	theme: DatasetTheme,
	visibility: Record<ChartKey, boolean>,
	topic?: DatasetTopic,
) {
	return CHART_DATASET_DEFINITIONS.flatMap((definition) =>
		getChartDefinitions(definition)
			.filter(
				(chart) =>
					themeOfChart(chart) === theme &&
					(topic === undefined || chart.topic === topic) &&
					visibility[chart.key],
			)
			.map((chart) => ({ definition, chart })),
	).sort((left, right) => compareChartsByTopic(left.chart, right.chart));
}

export default function ChartCards({
	theme,
	topic,
	visibility,
	activeDataset,
	datasets,
	selectedArea,
	comparedArea = null,
	codeMapper,
	activeViz,
	setActiveViz,
	aggregator,
	boundaryData,
	location,
}: ChartCardsProps) {
	const definitions = useMemo(
		() => getVisibleChartDefinitions(theme, visibility, topic),
		[theme, visibility, topic],
	);
	const aggregatedData = useMemo(
		() =>
			Object.fromEntries(
				definitions.map(({ definition, chart }) => [
					definition.type + chart.key,
					chart.calculateStats
						? aggregateDataset(
								{
									datasets: datasets[definition.type],
									boundaryType: definition.boundaryType,
									keyBy: chart.keyBy,
									calculateStats: chart.calculateStats,
								},
								aggregator,
								boundaryData,
								location,
							)
						: null,
				]),
			),
		[definitions, datasets, aggregator, boundaryData, location],
	);

	return definitions.map(({ definition, chart }) => {
		const presentation = getChartPresentation(chart.key);
		if (!presentation) {
			console.error(`No chart presentation registered for ${chart.key}.`);
			return null;
		}
		const Chart = presentation.component;
		const boundaryType =
			activeDataset?.type === definition.type &&
			"boundaryType" in activeDataset
				? (activeDataset.boundaryType ?? definition.boundaryType)
				: definition.boundaryType;
		const props: ChartComponentProps = {
			activeDataset,
			availableDatasets: withActiveBoundaries(
				datasets[definition.type],
				activeDataset,
			),
			aggregatedData: aggregatedData[definition.type + chart.key],
			year: chart.year,
			datasetId: chart.datasetId,
			selectedArea: selectedAreaForChart(selectedArea, boundaryType),
			comparedArea: selectedAreaForChart(comparedArea, boundaryType),
			codeMapper,
			activeViz,
			setActiveViz,
			boundaryData,
			location,
			card: chart.card,
			cardForOptions: chart.cardForOptions,
			seriesForOptions: chart.seriesForOptions,
			breakdown: chart.breakdown,
			bars: chart.bars,
			deprivation: chart.deprivation,
		};
		return <ViewportGatedChart key={chart.key} Chart={Chart} {...props} />;
	});
}
