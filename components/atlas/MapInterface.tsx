"use client";

import { useMapSession } from "@/lib/map/useMapSession";
import { MapTooltip } from "@components/atlas/MapTooltip";
import MapView from "@components/atlas/MapView";
import { ShowPanelsButton } from "@components/ui-overlay/ShowPanelsButton";
import UIOverlay from "@components/ui-overlay/UIOverlay";
import type { ActiveViz, Datasets } from "@lib/types";
import type { CustomDataset } from "@/lib/types/custom";
import type { NetworkDataset } from "@/lib/types/network";
import { MapOptionsProvider } from "@/lib/context/MapOptionsContext";
import { ThemeProvider } from "@/lib/context/ThemeContext";
import type { MapOptions } from "@/lib/types/mapOptions";

interface MapInterfaceProps {
	datasets: Datasets;
	datasetsLoading: boolean;
	activeViz: ActiveViz;
	setActiveViz: (value: ActiveViz) => void;
	mapOptions: MapOptions;
	setMapOptions: (
		type: keyof MapOptions,
		options: Partial<MapOptions[keyof MapOptions]>,
	) => void;
	selectedLocation: string;
	setSelectedLocation: (location: string) => void;
	customDatasets: CustomDataset[];
	addCustomDataset: (dataset: CustomDataset) => void;
	roadSafetyDatasets: CustomDataset[];
	networkDatasets: NetworkDataset[];
	onError?: (error: Error) => void;
}

export default function MapInterface({
	datasets,
	datasetsLoading,
	activeViz,
	setActiveViz,
	mapOptions,
	setMapOptions,
	selectedLocation,
	setSelectedLocation,
	customDatasets,
	addCustomDataset,
	roadSafetyDatasets,
	networkDatasets,
	onError,
}: MapInterfaceProps) {
	const session = useMapSession({
		datasets,
		datasetsLoading,
		activeViz,
		selectedLocation,
		setSelectedLocation,
		customDatasets,
		roadSafetyDatasets,
		networkDatasets,
		mapOptions,
		setMapOptions,
		onError,
	});

	return (
		<MapOptionsProvider value={mapOptions}>
			<ThemeProvider value={mapOptions.baseStyle.id === "darkMatter"}>
				<div className="relative w-full h-screen">
					{mapOptions.visibility.hideOverlay ? (
						<ShowPanelsButton
							onClick={() =>
								setMapOptions("visibility", {
									hideOverlay: false,
								})
							}
						/>
					) : (
						<UIOverlay
							selectedLocation={selectedLocation}
							selectedArea={session.selectedArea}
							comparedArea={session.comparedArea}
							clickedArea={session.clickedArea}
							geojson={session.geojson}
							boundaryData={session.boundaryData}
							mapOptions={session.activeMapOptions}
							codeMapper={session.codeMapper}
							onMapOptionsChange={session.handleMapOptionsChange}
							onLocationClick={session.onLocationClick}
							onWardSearch={session.onWardSearch}
							onZoomIn={session.onZoomIn}
							onZoomOut={session.onZoomOut}
							activeDataset={session.activeDataset}
							activeViz={activeViz}
							setActiveViz={setActiveViz}
							mapManager={session.mapManager}
							chartsLoading={session.chartsLoading}
							datasets={session.normalizedDatasets}
							customDatasets={customDatasets}
							addCustomDataset={addCustomDataset}
							roadSafetyDatasets={roadSafetyDatasets}
							networkDatasets={networkDatasets}
							onExport={session.onExport}
							boundaryScale={session.boundaryScale}
						/>
					)}
					<MapView
						activeDataset={session.activeDataset}
						activeViz={activeViz}
						geojson={session.geojson}
						mapManager={session.mapManager}
						mapOptions={session.activeMapOptions}
						handleMapContainer={session.handleMapContainer}
						styleReady={session.styleReady}
						selectedLocation={selectedLocation}
					/>
					<MapTooltip
						area={session.hoveredArea}
						dataset={session.activeDataset}
						mapOptions={session.activeMapOptions}
						view={activeViz.view}
						geojson={session.geojson}
					/>
				</div>
			</ThemeProvider>
		</MapOptionsProvider>
	);
}
