"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useMapManager } from "@lib/map/useMapManager";
import { useInteractionHandlers } from "@/lib/map/useInteractionHandlers";
import { useBoundaryData } from "@/lib/data/boundaries/useBoundaryData";
import { useActiveDatasetGeometry } from "@/lib/data/boundaries/useActiveDatasetGeometry";
import { useCodeMapper } from "@/lib/areas/useCodeMapper";
import { useMapInitialization } from "@/lib/map/useMapInitialization";
import { useEscapeToDeselect } from "@/lib/map/useEscapeToDeselect";
import { useMapStyle } from "@/lib/map/useMapStyle";
import { useMapCamera } from "@/lib/map/useMapCamera";
import { useSearchedArea } from "@/lib/map/useSearchedArea";
import { useLocalElectionDatasets } from "@/lib/elections/useLocalElectionDatasets";
import { getActiveDataset } from "@/lib/datasets/activeDataset";
import { boundaryTypeForDatasetType } from "@/lib/datasets/boundaryRequirements";
import type { ActiveViz, Datasets } from "@lib/types";
import type { CustomDataset } from "@/lib/types/custom";
import type { NetworkDataset } from "@/lib/types/network";
import { baseMapStyleUrl } from "@/lib/config/baseMapStyles";
import { MAP_CONFIG } from "@/lib/config/map";
import type { MapOptions } from "@/lib/types/mapOptions";
import { gazetteer } from "@lib/data/gazetteer/static";
import { useBoundaryScale } from "@/lib/conversion/useBoundaryScale";
import type { ScaleGeography } from "@/lib/conversion/types";
import { isItlBoundary } from "@/lib/types/areas";
import { mapOptionsFor, mapOptionsKey } from "./editionOptions";
import { addLocalAuthorityLookup } from "./manager/localAuthorityLookup";

type MapSessionOptions = {
	datasets: Datasets;
	datasetsLoading: boolean;
	activeViz: ActiveViz;
	selectedLocation: string;
	setSelectedLocation: (location: string) => void;
	customDatasets: CustomDataset[];
	roadSafetyDatasets: CustomDataset[];
	networkDatasets: NetworkDataset[];
	onError?: (error: Error) => void;
	mapOptions: MapOptions;
	setMapOptions: (
		type: keyof MapOptions,
		options: Partial<MapOptions[keyof MapOptions]>,
	) => void;
};

/** Coordinate map lifecycle, data geometry, and map-facing commands. */
export function useMapSession({
	datasets,
	datasetsLoading,
	activeViz,
	selectedLocation,
	setSelectedLocation,
	customDatasets,
	roadSafetyDatasets,
	networkDatasets,
	onError,
	mapOptions,
	setMapOptions,
}: MapSessionOptions) {
	const codeMapper = useCodeMapper();
	const { getLadForWard } = codeMapper;
	const {
		boundaryData,
		wardCodes,
		constituencyLadOverlaps,
		isLoading: boundariesLoading,
		error: boundaryError,
	} = useBoundaryData(
		boundaryTypeForDatasetType(activeViz.datasetType),
		selectedLocation,
		codeMapper,
	);

	useEffect(() => {
		if (boundaryError) onError?.(boundaryError);
	}, [boundaryError, onError]);

	const { mapRef, handleMapContainer, mapReady } = useMapInitialization({
		...MAP_CONFIG,
		style: baseMapStyleUrl(mapOptions.baseStyle.id),
		initialBounds: gazetteer.boundsOf(selectedLocation),
		fitBoundsPadding: MAP_CONFIG.fitBoundsPadding,
	});
	const styleReady = useMapStyle(mapRef, mapReady, mapOptions.baseStyle.id);
	const {
		handlers: interactionHandlers,
		hoveredArea,
		clickedArea,
		selectedArea,
		comparedArea,
	} = useInteractionHandlers({ setSelectedLocation });
	const publishedDataset = useMemo(
		() =>
			getActiveDataset(datasets, activeViz, [
				...customDatasets,
				...roadSafetyDatasets,
				...networkDatasets,
			]),
		[
			datasets,
			activeViz,
			customDatasets,
			roadSafetyDatasets,
			networkDatasets,
		],
	);
	const { datasetType, datasetYear } = activeViz;
	const activeMapOptions = useMemo(
		() => mapOptionsFor(mapOptions, datasetType, datasetYear),
		[mapOptions, datasetType, datasetYear],
	);
	const handleMapOptionsChange = useCallback<typeof setMapOptions>(
		(type, options) =>
			setMapOptions(
				type === datasetType
					? mapOptionsKey(datasetType, datasetYear)
					: type,
				options,
			),
		[setMapOptions, datasetType, datasetYear],
	);
	// The boundary scale can redraw a declared dataset on another boundary set.
	const { dataset: activeDataset, scale: scaleState } = useBoundaryScale(
		publishedDataset,
		activeMapOptions,
		activeViz.view,
		datasets["regional-gdp"],
	);
	const needsLocalAuthorityLookup =
		activeDataset !== null &&
		"boundaryType" in activeDataset &&
		typeof activeDataset.boundaryType === "string" &&
		isItlBoundary(activeDataset.boundaryType);
	useEffect(() => {
		const map = mapRef.current;
		if (map && mapReady && styleReady && needsLocalAuthorityLookup)
			return addLocalAuthorityLookup(map);
	}, [mapRef, mapReady, styleReady, needsLocalAuthorityLookup]);

	const { geometry: geojson } = useActiveDatasetGeometry(
		activeDataset,
		selectedLocation,
		getLadForWard,
		constituencyLadOverlaps,
	);
	const mapManager = useMapManager({
		mapRef,
		mapReady,
		interactionHandlers,
	});
	const clearSelection = useCallback(() => {
		interactionHandlers.clearAreaLock();
		mapManager?.eventHandler.clearAreaLock();
	}, [interactionHandlers, mapManager]);
	useEffect(() => {
		clearSelection();
	}, [selectedLocation, clearSelection]);
	// An area only hovered over is left to the pointer.
	const deselect = useCallback(() => {
		if (mapManager?.eventHandler.hasLockedArea) clearSelection();
	}, [mapManager, clearSelection]);
	useEscapeToDeselect(deselect);
	// An area picked on one level is not drawn on another, so moving the
	// boundary scale lets go of it.
	const boundaryScale = useMemo(
		() =>
			scaleState && {
				...scaleState,
				select: (geography: ScaleGeography, converted?: boolean) => {
					const convertedView =
						converted ?? geography !== scaleState.published;
					if (
						geography !== scaleState.current ||
						convertedView !== scaleState.converted
					)
						clearSelection();
					scaleState.select(geography, converted);
				},
			},
		[scaleState, clearSelection],
	);
	const { onLocationClick, onZoomIn, onZoomOut, onExport } = useMapCamera(
		mapRef,
		selectedLocation,
		styleReady,
		setSelectedLocation,
	);
	// Declared after the effect clearing the selection of the last location, so
	// a searched ward is selected once that has run.
	const onWardSearch = useSearchedArea({
		mapManager,
		codeMapper,
		selectedLocation,
		onLocationClick,
		clearSelection,
		drawn: geojson,
	});
	const electionNormalizedDatasets = useLocalElectionDatasets(
		datasets,
		wardCodes,
		codeMapper,
	);
	const normalizedDatasets = useMemo(
		() => ({
			...electionNormalizedDatasets,
			// The card aggregates ITL3 only. The map can draw any published tier.
			"regional-gdp": Object.fromEntries(
				Object.entries(
					electionNormalizedDatasets["regional-gdp"],
				).filter(([, dataset]) => dataset.boundaryType === "itl3"),
			),
		}),
		[electionNormalizedDatasets],
	);

	return {
		hoveredArea,
		clickedArea,
		selectedArea,
		comparedArea,
		boundaryData,
		codeMapper,
		/** The options the map and legend read, for the edition on the map. */
		activeMapOptions,
		handleMapOptionsChange,
		onLocationClick,
		onWardSearch,
		onZoomIn,
		onZoomOut,
		onExport,
		activeDataset,
		boundaryScale,
		geojson,
		mapManager,
		styleReady,
		handleMapContainer,
		normalizedDatasets,
		chartsLoading: datasetsLoading || boundariesLoading || !mapManager,
	};
}
