import { useMemo, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { SearchPanel } from "@components/panels/SearchPanel";
import { MapButtons } from "@components/map-options/MapButtons";
import LegendPanel from "@components/legend/LegendPanel";
import type { BoundaryScale } from "@/lib/conversion/useBoundaryScale";
import LocationPanel from "@components/panels/LocationPanel";
import MapOptionsPane from "@components/map-options/MapOptions";
import { ChartPanelShell } from "@components/charts/ChartPanelShell";
import type {
	ActiveViz,
	BoundaryData,
	BoundaryGeojson,
	Dataset,
	Datasets,
	SelectedArea,
} from "@lib/types";
import type { CustomDataset } from "@/lib/types/custom";
import type { NetworkDataset } from "@/lib/types/network";
import type { MapOptions } from "@/lib/types/mapOptions";
import type { CodeMapper } from "@/lib/data/boundaries/codeMapper";
import type { SearchedWard } from "@/lib/atlas/atlasPlaces";
import type { MapManager } from "@/lib/map/manager/mapManager";
import { CATEGORY_DATASET_TYPES } from "@/lib/datasets/categories";
import { PanelContext } from "@/lib/context/PanelContext";
import { ExcludedCategoriesContext } from "@/lib/context/ExcludedCategoriesContext";
import { MobilePanels } from "./MobilePanels";
import { excludedCategoriesForMapOptions } from "./excludedCategories";

const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

function ChartPanelLoading() {
	return (
		<ChartPanelShell>
			{() => (
				<div
					className="flex-1"
					role="status"
					aria-label="Loading data panel"
				/>
			)}
		</ChartPanelShell>
	);
}

const ChartPanel = dynamic(() => import("@components/charts/ChartPanel"), {
	ssr: false,
	loading: ChartPanelLoading,
});

// Loaded apart from the chart panel, so each layout fetches only the charts
// it shows.
const ActiveChartCard = dynamic(() => import("./ActiveChartCard"), {
	ssr: false,
});

function subscribeToDesktopLayout(onStoreChange: () => void) {
	const mediaQuery = window.matchMedia(DESKTOP_MEDIA_QUERY);
	mediaQuery.addEventListener("change", onStoreChange);
	return () => mediaQuery.removeEventListener("change", onStoreChange);
}

function getDesktopLayoutSnapshot() {
	return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

/**
 * Whether the desktop panels fit, or null on the server and while hydrating,
 * when the viewport is not yet known. Both layouts are drawn until then, and
 * CSS shows the one that fits, so the first paint already has its panels
 * (drawing none held back the page's largest paint and shifted the layout
 * when they appeared).
 */
function useIsDesktopLayout(): boolean | null {
	return useSyncExternalStore(
		subscribeToDesktopLayout,
		getDesktopLayoutSnapshot,
		() => null,
	);
}

interface UIOverlayProps {
	datasets: Datasets;
	customDatasets: CustomDataset[];
	addCustomDataset: (dataset: CustomDataset) => void;
	roadSafetyDatasets: CustomDataset[];
	networkDatasets: NetworkDataset[];
	activeDataset: Dataset | null;
	chartsLoading: boolean;
	activeViz: ActiveViz;
	setActiveViz: (value: ActiveViz) => void;
	selectedLocation: string;
	selectedArea: SelectedArea | null;
	/** The clicked area while another is hovered. */
	comparedArea: SelectedArea | null;
	/** The clicked area, whatever the pointer is over. */
	clickedArea: SelectedArea | null;
	/** The boundaries drawn on the map. */
	geojson: BoundaryGeojson | null;
	boundaryData: BoundaryData;
	mapOptions: MapOptions;
	codeMapper?: CodeMapper;
	mapManager: MapManager | null;
	onMapOptionsChange: (
		type: keyof MapOptions,
		options: Partial<MapOptions[typeof type]>,
	) => void;
	onLocationClick: (location: string) => void;
	onWardSearch: (ward: SearchedWard) => void;
	onZoomIn: () => void;
	onZoomOut: () => void;
	onExport: () => void;
	boundaryScale?: BoundaryScale | null;
}

export default function UIOverlay({
	datasets,
	customDatasets,
	addCustomDataset,
	roadSafetyDatasets,
	networkDatasets,
	activeDataset,
	activeViz,
	setActiveViz,
	chartsLoading,
	selectedLocation,
	selectedArea,
	comparedArea,
	clickedArea,
	geojson,
	boundaryData,
	mapOptions,
	codeMapper,
	mapManager,
	onMapOptionsChange,
	onLocationClick,
	onWardSearch,
	onZoomIn,
	onZoomOut,
	onExport,
	boundaryScale,
}: UIOverlayProps) {
	const isDesktopLayout = useIsDesktopLayout();
	// The selected area is one the converted boundaries draw.
	const convertedArea =
		!!selectedArea && selectedArea.type === boundaryScale?.current;
	const estimatedShare = convertedArea
		? boundaryScale?.estimatedShare?.(selectedArea.code)
		: undefined;
	const panelContextValue = {
		selectedArea,
		comparedArea,
		selectedLocation,
		converted: !!boundaryScale?.converted,
		estimatedShare,
		unconvertedArea:
			!!boundaryScale?.estimatedShare &&
			convertedArea &&
			estimatedShare === undefined,
	};
	const excludedCategories = useMemo(
		() => excludedCategoriesForMapOptions(mapOptions),
		[
			mapOptions["general-election"].excluded,
			mapOptions["general-election"].mode,
			mapOptions["general-election"].selected,
			mapOptions["local-election"].excluded,
			mapOptions["local-election"].mode,
			mapOptions["local-election"].selected,
			...CATEGORY_DATASET_TYPES.flatMap((type) => [
				mapOptions[type].excluded,
				mapOptions[type].mode,
				mapOptions[type].selected,
			]),
			mapOptions.custom.excludedPointValues,
			mapOptions.custom.selectedPointValue,
		],
	);

	const chartProps = {
		datasets,
		customDatasets,
		addCustomDataset,
		roadSafetyDatasets,
		networkDatasets,
		activeViz,
		setActiveViz,
		activeDataset,
		chartsLoading,
		selectedArea,
		comparedArea,
		boundaryData,
		codeMapper,
		mapManager,
		location: selectedLocation,
	};

	const legendPanel = (menuBelow: boolean) => (
		<LegendPanel
			menuBelow={menuBelow}
			setActiveViz={setActiveViz}
			activeDataset={activeDataset}
			activeViz={activeViz}
			mapOptions={mapOptions}
			onMapOptionsChange={onMapOptionsChange}
			mapManager={mapManager}
			boundaryData={boundaryData}
			location={selectedLocation}
			datasets={datasets}
			boundaryScale={boundaryScale}
			clickedArea={clickedArea}
			geojson={geojson}
		/>
	);

	return (
		<PanelContext.Provider value={panelContextValue}>
			<ExcludedCategoriesContext.Provider value={excludedCategories}>
				<div className="fixed inset-0 z-50 size-full pointer-events-none">
					{/* Each layout keeps its wrapper, so the one that fits is not
					    remounted once the viewport is known. md is the 768px
					    DESKTOP_MEDIA_QUERY. */}
					<div className="hidden md:contents">
						{isDesktopLayout !== false && (
							<>
								<div className="absolute top-3.5 left-3.5 z-10">
									<SearchPanel
										selectedLocation={selectedLocation}
										onLocationClick={onLocationClick}
										onWardSearch={onWardSearch}
										populations={
											datasets.population[2022]
												?.locationPopulations
										}
										codeMapper={codeMapper}
									/>
								</div>
								<div className="absolute bottom-3.5 left-3.5 z-10">
									<MapButtons
										onZoomIn={onZoomIn}
										onZoomOut={onZoomOut}
										onMapOptionsChange={onMapOptionsChange}
										mapOptions={mapOptions}
										onExport={onExport}
									/>
								</div>
								{/* Between the map buttons and the chart panel. */}
								<div className="absolute bottom-3.5 left-[68px] right-[340px] lg:right-[378px] flex justify-center">
									{legendPanel(false)}
								</div>
								<div className="absolute right-0 flex h-full">
									<ChartPanel {...chartProps} />
								</div>
							</>
						)}
					</div>
					<div className="contents md:hidden">
						{isDesktopLayout !== true && (
							<MobilePanels
								isDark={
									mapOptions.baseStyle.id === "darkMatter"
								}
								activeChartCard={
									<ActiveChartCard {...chartProps} />
								}
								renderChartPanel={(closePanel) => (
									<ChartPanel
										{...chartProps}
										setActiveViz={(viz) => {
											setActiveViz(viz);
											closePanel();
										}}
										cardsOnly
									/>
								)}
								renderLocationPanel={(closePanel) => (
									<LocationPanel
										populationDataset={
											datasets.population[2022]
										}
										selectedLocation={selectedLocation}
										onLocationClick={(location) => {
											onLocationClick(location);
											closePanel();
										}}
									/>
								)}
								mapOptions={
									<MapOptionsPane
										onZoomIn={onZoomIn}
										onZoomOut={onZoomOut}
										handleMapOptionsChange={
											onMapOptionsChange
										}
										mapOptions={mapOptions}
										onExport={onExport}
									/>
								}
								legend={legendPanel(true)}
							/>
						)}
					</div>
				</div>
			</ExcludedCategoriesContext.Provider>
		</PanelContext.Provider>
	);
}
