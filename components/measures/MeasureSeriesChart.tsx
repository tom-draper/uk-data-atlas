"use client";

import { useMemo } from "react";
import type { ChartComponentProps } from "@/components/charts/chartComponentTypes";
import {
	isLocalAuthorityEstimate,
	LOCAL_AUTHORITY_ESTIMATE_NOTE,
} from "@/components/charts/LocalAuthorityEstimateIndicator";
import { MeasureSeriesCard } from "@/components/measures/MeasureSeriesCard";
import { useCurrentMapOptions } from "@/lib/context/MapOptionsContext";
import { formatDatasetCoverage } from "@/lib/datasets/coverage";
import {
	areaForMeasure,
	publishedAreaCode,
	wardsWithin,
} from "@/lib/measures/area";
import { earlierAreas } from "@/lib/measures/earlier";
import { areaCodesInScope } from "@/lib/measures/scope";
import type { CodeYearResolver } from "@/lib/data/boundaries/codeMapper";
import type { LadResolver } from "@/lib/areas/selectedAreaLad";
import type { Dataset, DatasetCoverage, ActiveViz } from "@/lib/types";

type SeriesDataset = DatasetCoverage & {
	id: string;
	type: ActiveViz["datasetType"] & Dataset["type"];
};

/**
 * The history card of any dataset whose declaration sets `display.series`.
 * It names no dataset: the measure, release and wording are the declaration's.
 */
export default function MeasureSeriesChart({
	seriesForOptions,
	boundaryData,
	activeDataset,
	availableDatasets,
	selectedArea,
	comparedArea = null,
	year,
	codeMapper,
	setActiveViz,
}: ChartComponentProps) {
	const options = useCurrentMapOptions();
	const series = seriesForOptions?.(options);
	const geography = series?.request.geography;
	const boundaryYear = series?.request.boundaryYear;
	const scope = useMemo(
		() =>
			geography && boundaryYear !== undefined
				? areaCodesInScope(boundaryData, geography, boundaryYear)
				: null,
		[boundaryData, geography, boundaryYear],
	);
	const generation = codeMapper?.getMappingGeneration() ?? 0;
	const dataset = (
		availableDatasets as Record<string, SeriesDataset> | undefined
	)?.[year];
	// A ward measure shows a selected authority or constituency as its wards combined.
	const members = useMemo(
		() =>
			geography && boundaryYear !== undefined
				? wardsWithin(
						selectedArea,
						geography,
						boundaryYear,
						codeMapper,
					)?.map((code) => publishedAreaCode(dataset, code))
				: undefined,
		// The mapper is a stable object; its generation says when it has loaded.
		[selectedArea, geography, boundaryYear, generation, dataset],
	);
	if (!series || !dataset) return null;

	const measured = (of: typeof selectedArea) => {
		const code = areaForMeasure(
			of,
			series.request.geography,
			series.request.boundaryYear,
			codeMapper as (CodeYearResolver & LadResolver) | undefined,
		);
		return code ? publishedAreaCode(dataset, code) : null;
	};
	const area = members ? null : measured(selectedArea);

	// A page of one area shows it as its scope; its history is that area's own,
	// so it reads the area, earlier codes and all.
	const shown = area ?? (!members && scope?.length === 1 ? scope[0]! : null);
	const earlier =
		shown !== null && series.earlier
			? earlierAreas(
					shown,
					series.request.geography,
					series.request.boundaryYear,
					series.earlier,
					codeMapper as CodeYearResolver | undefined,
				)
			: undefined;

	return (
		<MeasureSeriesCard
			request={series.request}
			scope={members ?? scope}
			area={shown}
			compared={members ? null : measured(comparedArea)}
			earlier={earlier}
			countMeasure={series.countMeasure}
			countDimensions={series.countDimensions}
			breaks={series.breaks}
			combine={series.combine}
			heading={series.heading}
			period={String(series.period)}
			accent={series.accent}
			color={series.line}
			title={[
				series.source,
				...(series.breaks ?? []).map((b) => b.label),
			].join(" ")}
			coverage={series.coverage ?? formatDatasetCoverage(dataset)}
			estimateNote={(hasData) =>
				isLocalAuthorityEstimate(
					selectedArea,
					hasData && series.request.geography !== "ward",
				)
					? LOCAL_AUTHORITY_ESTIMATE_NOTE
					: undefined
			}
			isActive={
				activeDataset?.type === dataset.type &&
				activeDataset.id === dataset.id
			}
			onClick={() =>
				setActiveViz({
					datasetId: dataset.id,
					datasetType: dataset.type,
					datasetYear: year,
				})
			}
		/>
	);
}
