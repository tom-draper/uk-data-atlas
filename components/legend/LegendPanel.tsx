"use client";

import { PARTIES } from "@uk-data-atlas/datasets";
import { themes } from "@/lib/map/colorScale";
import { categoryColor, isCategoryDataset } from "@/lib/datasets/categories";
import type { MapOptions } from "@/lib/types/mapOptions";
import {
	declaredDisplay as displayOf,
	declaredMeasure as measureOf,
} from "@/lib/datasets/declared";
import {
	LegendMarkerContext,
	type LegendMarker,
} from "@/lib/context/LegendMarkerContext";
import { areaSizeOf } from "@/lib/datasets/areaSize";
import { mapReading, mapTitle } from "@/lib/datasets/mapReading";
import type {
	ActiveViz,
	BoundaryGeojson,
	Dataset,
	Datasets,
	PartyCode,
	SelectedArea,
} from "@/lib/types";
import type { BoundaryData } from "@uk-data-atlas/datasets";
import type { MapManager } from "@/lib/map/manager/mapManager";
import { useIsDark } from "@/lib/context/ThemeContext";
import {
	RangeControl,
	type RangeControlProps,
} from "@/components/controls/RangeControl";
import { GlassBox } from "../panels/GlassBox";
import { panelHeaderDetails } from "../panels/PanelHeader";
import LegendContent from "./LegendContent";
import { BoundaryMenu } from "./BoundaryScale";
import type { BoundaryScale as Scale } from "@/lib/conversion/useBoundaryScale";
import {
	partyLegendItems,
	useCategoryLegendItems,
	useLegendAggregates,
} from "./legendData";
import {
	DeclaredMeasure,
	ElectionMetric,
	LifeExpectancyKind,
} from "./LegendSupplementalPanels";
import type { MapOptionsChangeHandler } from "./types";
import { useLegendControls } from "./useLegendControls";

interface LegendPanelProps {
	activeDataset: Dataset | null;
	activeViz: ActiveViz;
	mapOptions: MapOptions;
	onMapOptionsChange: MapOptionsChangeHandler;
	setActiveViz?: (viz: ActiveViz) => void;
	mapManager: MapManager | null;
	boundaryData: BoundaryData;
	location: string | null;
	datasets: Datasets;
	boundaryScale?: Scale | null;
	/** The clicked area, whose figure the legend marks. */
	clickedArea?: SelectedArea | null;
	geojson?: BoundaryGeojson | null;
	/** Opens the menu of areas downwards, for a legend at the top. */
	menuBelow?: boolean;
}

export default function LegendPanel({
	activeDataset,
	activeViz,
	mapOptions,
	onMapOptionsChange,
	setActiveViz,
	mapManager,
	boundaryData,
	location,
	datasets,
	boundaryScale,
	clickedArea = null,
	geojson = null,
	menuBelow = false,
}: LegendPanelProps) {
	const controls = useLegendControls(
		activeDataset,
		mapOptions,
		onMapOptionsChange,
	);
	const activeTheme =
		themes.find((theme) => theme.id === controls.displayOptions.theme.id) ??
		themes[0];
	// Themes list their highest shade first.
	const themeGradient = `linear-gradient(to left, ${activeTheme.colors.join(", ")})`;
	const overlayOpacity = Math.min(
		1,
		(controls.displayOptions.visibility.overlayOpacity ?? 1) + 0.2,
	);
	const aggregates = useLegendAggregates(
		datasets,
		mapManager,
		boundaryData,
		location,
	);
	const parties = partyLegendItems(activeDataset, aggregates);
	const categories = useCategoryLegendItems(activeDataset, boundaryData);
	const isDark = useIsDark();
	const electionSupportsTurnout =
		(activeDataset?.type === "general-election" ||
			activeDataset?.type === "local-election") &&
		Object.values(activeDataset.data).some(
			({ turnoutPercent }) => turnoutPercent > 0,
		);

	if (!activeDataset) return null;
	const waitingForLegend =
		(controls.electionType && parties.length === 0) ||
		(isCategoryDataset(activeDataset.type) && categories.length === 0);
	if (waitingForLegend && !boundaryScale) return null;

	const reading =
		clickedArea &&
		mapReading(
			activeDataset,
			clickedArea.code,
			mapOptions,
			activeViz.view,
			(code) => areaSizeOf(geojson, clickedArea.type, code),
		);

	const areaName = clickedArea && panelHeaderDetails(null, clickedArea).title;
	const marker: LegendMarker | null =
		areaName && reading?.text && reading.value !== null
			? { name: areaName, text: reading.text, value: reading.value }
			: null;
	const title = mapTitle(activeDataset, activeViz.view);
	const fadeTo = isDark ? "#1f2937" : "#f5f5f5";

	const percentageRange = controls.showElectionTurnout ? (
		<PercentageRange
			range={controls.electionTurnoutRange}
			gradient={themeGradient}
			opacity={overlayOpacity}
			onRangeInput={controls.handleElectionTurnoutRangeInput}
			onRangeChangeEnd={controls.handleElectionTurnoutRangeChangeEnd}
		/>
	) : controls.showElectionPct ? (
		<PercentageRange
			range={controls.electionRange}
			gradient={`linear-gradient(to left, ${PARTIES[controls.electionOptions?.selected as PartyCode]?.color || "#999"}, ${fadeTo})`}
			opacity={overlayOpacity}
			onRangeInput={controls.handleElectionRangeInput}
			onRangeChangeEnd={controls.handleElectionRangeChangeEnd}
		/>
	) : controls.categoryOptions?.mode === "percentage" ? (
		<PercentageRange
			range={controls.categoryRange}
			gradient={`linear-gradient(to left, ${categoryColor(activeDataset.type, controls.categoryOptions.selected ?? "")}, ${fadeTo})`}
			opacity={overlayOpacity}
			onRangeInput={controls.handleCategoryRangeInput}
			onRangeChangeEnd={controls.handleCategoryRangeChangeEnd}
		/>
	) : null;
	// It comes and goes with a click on the buttons beside it. At the bottom of
	// the screen the panel grows upwards, so it goes on top and they stay put.
	const rangeOnTop = !menuBelow;

	return (
		<LegendMarkerContext.Provider value={marker}>
			<GlassBox className="w-full max-w-[560px] px-3.5 py-3">
				{!waitingForLegend && rangeOnTop && percentageRange && (
					<div className="mb-2">{percentageRange}</div>
				)}
				<div className="flex flex-wrap items-center gap-x-2 gap-y-2">
					<div data-legend-title="" className="leading-snug">
						<strong className="font-semibold">{title.name}</strong>{" "}
						<span
							className={
								isDark ? "text-gray-400" : "text-slate-600"
							}
						>
							{title.period}
						</span>
					</div>
					{!waitingForLegend && (
						<LegendMeasures
							activeDataset={activeDataset}
							controls={controls}
							electionSupportsTurnout={electionSupportsTurnout}
							lifeExpectancy={datasets["life-expectancy"]}
							setActiveViz={setActiveViz}
							onMapOptionsChange={onMapOptionsChange}
						/>
					)}
					{boundaryScale && (
						<div className="ml-auto">
							<BoundaryMenu
								scale={boundaryScale}
								below={menuBelow}
							/>
						</div>
					)}
				</div>
				{!waitingForLegend && (
					<div className="mt-1.5 flex flex-col gap-1">
						{/* The bar names the area where there is one to mark. */}
						{areaName && reading?.text && !marker && (
							<p className="text-xs">
								{areaName}{" "}
								<strong className="font-semibold">
									{reading.text}
								</strong>
							</p>
						)}
						<LegendContent
							activeDataset={activeDataset}
							activeViz={activeViz}
							displayOptions={controls.displayOptions}
							themeGradient={themeGradient}
							overlayOpacity={overlayOpacity}
							isDark={isDark}
							parties={parties}
							categories={categories}
							onRangeInput={controls.handleRangeInput}
							onRangeChangeEnd={controls.handleRangeChangeEnd}
							onPartyClick={(id) =>
								controls.handlePartyClick(id as PartyCode)
							}
							onPartyRightClick={(id) =>
								controls.handlePartyRightClick(id as PartyCode)
							}
							onCategoryClick={controls.handleCategoryClick}
							onCategoryRightClick={
								controls.handleCategoryRightClick
							}
							onPointLegendClick={controls.handlePointLegendClick}
							onPointLegendRightClick={
								controls.handlePointLegendRightClick
							}
							onNetworkClick={controls.handleNetworkClick}
							onNetworkRightClick={
								controls.handleNetworkRightClick
							}
						/>
						{!rangeOnTop && percentageRange}
					</div>
				)}
			</GlassBox>
		</LegendMarkerContext.Provider>
	);
}

/** The choice of what is mapped, for a dataset with more than one figure. */
function LegendMeasures({
	activeDataset,
	controls,
	electionSupportsTurnout,
	lifeExpectancy,
	setActiveViz,
	onMapOptionsChange,
}: {
	activeDataset: Dataset;
	controls: ReturnType<typeof useLegendControls>;
	electionSupportsTurnout: boolean;
	lifeExpectancy: Datasets["life-expectancy"] | undefined;
	setActiveViz?: (viz: ActiveViz) => void;
	onMapOptionsChange: MapOptionsChangeHandler;
}) {
	if (activeDataset.type === "life-expectancy" && setActiveViz)
		return (
			<LifeExpectancyKind
				kind={activeDataset.id === "hle" ? "hle" : "le"}
				onChange={(id) => {
					const dataset = lifeExpectancy?.[id];
					if (dataset)
						setActiveViz({
							datasetId: dataset.id,
							datasetType: dataset.type,
							datasetYear: dataset.year,
							...(id === "hle"
								? { view: "healthy-life-expectancy" }
								: {}),
						});
				}}
			/>
		);

	const { electionType, electionOptions } = controls;
	if (electionSupportsTurnout && electionType && electionOptions)
		return (
			<ElectionMetric
				metric={electionOptions.metric ?? "votes"}
				onChange={(metric) =>
					onMapOptionsChange(electionType, { metric })
				}
			/>
		);

	const measures = displayOf(activeDataset.type)?.measures ?? [];
	if (measures.length < 2) return null;
	return (
		<DeclaredMeasure
			measure={
				measureOf(activeDataset.type, controls.displayOptions)?.id ?? ""
			}
			measures={measures}
			groupPay={
				activeDataset.type === "income" ||
				activeDataset.type === "workplace-income"
			}
			onChange={(measure) =>
				onMapOptionsChange(activeDataset.type as keyof MapOptions, {
					measure,
					colorRange: {
						...measures.find(({ id }) => id === measure)!
							.colorRange,
					},
				})
			}
		/>
	);
}

function PercentageRange({
	range,
	...props
}: Omit<
	RangeControlProps,
	"min" | "max" | "currentMin" | "currentMax" | "labels"
> & { range: { min: number; max: number } }) {
	return (
		<RangeControl
			min={0}
			max={100}
			currentMin={range.min}
			currentMax={range.max}
			labels={[`${range.min.toFixed(0)}%`, `${range.max.toFixed(0)}%`]}
			{...props}
		/>
	);
}
