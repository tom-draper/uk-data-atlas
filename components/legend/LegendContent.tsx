"use client";

import type { ActiveViz, Dataset } from "@/lib/types";
import { getChartDatasetDefinition } from "@/lib/datasets";
import { isCategoryDataset } from "@/lib/datasets/categories";
import {
	declaredMapView,
	declaredDataRange,
	declaredMeasure,
	formatDisplay,
} from "@/lib/datasets/declared";
import { CategoryLegend, NetworkLegend, PartyLegend } from "./CategoryLegends";
import { CustomLegend } from "./CustomLegend";
import {
	BrexitLegend,
	DynamicRangeLegend,
	MapViewLegend,
} from "./RangeLegends";
import type {
	ColorRangeDatasetKey,
	CategoryDisplayData,
	PartyDisplayData,
} from "./types";
import type { MapOptions } from "@/lib/types/mapOptions";

interface LegendContentProps {
	activeDataset: Dataset | null;
	activeViz: ActiveViz;
	displayOptions: MapOptions;
	verticalThemeGradient: string;
	overlayOpacity: number;
	isDark: boolean;
	parties: PartyDisplayData[];
	categories: CategoryDisplayData[];
	onRangeInput: (key: ColorRangeDatasetKey, min: number, max: number) => void;
	onRangeChangeEnd: (key: ColorRangeDatasetKey) => void;
	onPartyClick: (id: string) => void;
	onPartyRightClick: (id: string) => void;
	onCategoryClick: (id: string) => void;
	onCategoryRightClick: (id: string) => void;
	onPointLegendClick: (value: string) => void;
	onPointLegendRightClick: (value: string) => void;
	onNetworkClick: (id: string) => void;
	onNetworkRightClick: (id: string) => void;
}

/** Routes each dataset to the legend renderer that owns its display model. */
export default function LegendContent({
	activeDataset,
	activeViz,
	displayOptions,
	verticalThemeGradient,
	overlayOpacity,
	isDark,
	parties,
	categories,
	onRangeInput,
	onRangeChangeEnd,
	onPartyClick,
	onPartyRightClick,
	onCategoryClick,
	onCategoryRightClick,
	onPointLegendClick,
	onPointLegendRightClick,
	onNetworkClick,
	onNetworkRightClick,
}: LegendContentProps) {
	if (!activeDataset) return null;

	const rangeControls = {
		displayOptions,
		verticalThemeGradient,
		overlayOpacity,
		onRangeInput,
		onRangeChangeEnd,
	};
	const chartDefinition = getChartDatasetDefinition(activeDataset.type);
	const mapView = declaredMapView(activeDataset.type, activeViz.view);
	if (mapView) return <MapViewLegend {...rangeControls} view={mapView} />;
	const declared = declaredMeasure(activeDataset.type, displayOptions);
	if (declared) {
		const { legend } = declared;
		const datasetKey = activeDataset.type as ColorRangeDatasetKey;
		const fromData = declaredDataRange(
			activeDataset.type,
			activeDataset as unknown as Parameters<typeof declaredDataRange>[1],
			displayOptions,
		);
		const configuredRange = displayOptions[datasetKey].colorRange;
		const usesInitialRange =
			configuredRange.min === declared.colorRange.min &&
			configuredRange.max === declared.colorRange.max;
		return (
			<DynamicRangeLegend
				{...rangeControls}
				datasetKey={datasetKey}
				absoluteRange={{
					min: Math.min(
						legend.min,
						fromData?.extent.min ?? legend.min,
					),
					max: Math.max(
						legend.max,
						fromData?.extent.max ?? legend.max,
					),
				}}
				defaultRange={declared.colorRange}
				formatLabel={(value) => formatDisplay(legend.format, value)}
				currentRange={usesInitialRange ? fromData?.range : undefined}
			/>
		);
	}
	if (chartDefinition?.map) {
		const { colorRange, legend, getColorRange } = chartDefinition.map;
		const dynamicRange = getColorRange?.(
			activeDataset as never,
			displayOptions,
		);
		const configuredRange =
			displayOptions[activeDataset.type as ColorRangeDatasetKey]
				.colorRange;
		const usesInitialRange =
			dynamicRange &&
			configuredRange.min === colorRange.min &&
			configuredRange.max === colorRange.max;
		return (
			<DynamicRangeLegend
				{...rangeControls}
				datasetKey={activeDataset.type as ColorRangeDatasetKey}
				absoluteRange={{
					min:
						dynamicRange?.min ??
						legend.bounds?.(displayOptions).min ??
						legend.min,
					max:
						dynamicRange?.max ??
						legend.bounds?.(displayOptions).max ??
						legend.max,
				}}
				defaultRange={{
					min: dynamicRange?.min ?? colorRange.min,
					max: dynamicRange?.max ?? colorRange.max,
				}}
				formatLabel={(value) => legend.format(value, displayOptions)}
				currentRange={usesInitialRange ? dynamicRange : undefined}
			/>
		);
	}

	switch (chartDefinition?.legendKind) {
		case "category":
			if (!isCategoryDataset(activeDataset.type)) return null;
			return (
				<CategoryLegend
					displayOptions={displayOptions}
					overlayOpacity={overlayOpacity}
					isDark={isDark}
					categories={categories}
					datasetType={activeDataset.type}
					onClick={onCategoryClick}
					onRightClick={onCategoryRightClick}
				/>
			);

		case "party":
			if (
				activeDataset.type !== "general-election" &&
				activeDataset.type !== "local-election"
			) {
				return null;
			}
			return (
				<PartyLegend
					displayOptions={displayOptions}
					overlayOpacity={overlayOpacity}
					isDark={isDark}
					parties={parties}
					datasetType={activeDataset.type}
					onClick={onPartyClick}
					onRightClick={onPartyRightClick}
				/>
			);

		case "brexit":
			if (
				activeDataset.type !== "brexit" &&
				activeDataset.type !== "brexit-constituency"
			) {
				return null;
			}
			return (
				<BrexitLegend
					{...rangeControls}
					datasetKey={activeDataset.type}
				/>
			);
	}

	switch (activeDataset.type) {
		case "network":
			if (!activeDataset.legend) return null;
			return (
				<NetworkLegend
					displayOptions={displayOptions}
					overlayOpacity={overlayOpacity}
					isDark={isDark}
					items={activeDataset.legend.map((item) => ({
						id: item.id,
						color: item.color,
						name: item.label,
					}))}
					onClick={onNetworkClick}
					onRightClick={onNetworkRightClick}
				/>
			);

		case "custom":
			return (
				<CustomLegend
					{...rangeControls}
					dataset={activeDataset}
					isDark={isDark}
					onPointLegendClick={onPointLegendClick}
					onPointLegendRightClick={onPointLegendRightClick}
				/>
			);

		default:
			return null;
	}
}
