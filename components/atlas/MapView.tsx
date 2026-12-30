import { useIsDark } from "@/lib/context/ThemeContext";
import { type MapManager } from "@/lib/map/manager";
import { useMapUpdates } from "@lib/map/useMapUpdates";
import { ActiveViz, BoundaryGeojson, Dataset } from "@/lib/types";
import { MapOptions } from "@/lib/types/mapOptions";

interface MapViewProps {
	activeDataset: Dataset | null;
	activeViz: ActiveViz;
	geojson: BoundaryGeojson | null;
	mapManager: MapManager | null;
	mapOptions: MapOptions;
	handleMapContainer: (node: HTMLDivElement | null) => void;
	styleReady: boolean;
	selectedLocation: string;
}

export default function MapView({
	activeDataset,
	activeViz,
	geojson,
	mapManager,
	mapOptions,
	handleMapContainer,
	styleReady,
	selectedLocation,
}: MapViewProps) {
	const isDark = useIsDark();
	useMapUpdates({
		geojson,
		activeViz,
		activeDataset,
		mapManager,
		mapOptions,
		styleReady,
		selectedLocation,
	});

	return (
		<div
			ref={handleMapContainer}
			className="atlas-map"
			data-dark={isDark || undefined}
			style={{
				width: "100%",
				height: "100%",
				position: "absolute",
				top: 0,
				left: 0,
			}}
		/>
	);
}
