import type { MapMouseEvent } from "maplibre-gl";
import { BOUNDARY_CATALOG, boundaryYears } from "@/lib/data/boundaries/catalog";
import { fetchBoundaryTiles } from "@/lib/data/boundaries/tiles";
import { pmtilesURL } from "@/lib/map/tilesUrl";
import type { SelectedLocalAuthority } from "@/lib/types/areas";
import type { MapInstance } from "@/lib/types/mapInstance";

const layerId = "atlas-local-authority-lookup";
const boundaryYear = boundaryYears("localAuthority")[0];

/** Adds a transparent, queryable layer while an ITL dataset is displayed. */
export function addLocalAuthorityLookup(map: MapInstance): () => void {
	let cancelled = false;
	const path = BOUNDARY_CATALOG.localAuthority.vintages[boundaryYear];
	void fetchBoundaryTiles("localAuthority", path)
		.then((tiles) => {
			if (cancelled) return;
			map.addSource(layerId, {
				type: "vector",
				url: pmtilesURL(tiles.href, window.location.href),
				minzoom: tiles.minZoom,
				maxzoom: tiles.maxZoom,
			});
			map.addLayer({
				id: layerId,
				type: "fill",
				source: layerId,
				"source-layer": "boundaries",
				paint: { "fill-opacity": 0 },
			});
		})
		.catch(() => {
			// The regional map and its own chart still work without this layer.
		});

	return () => {
		cancelled = true;
		if (map.getLayer(layerId)) map.removeLayer(layerId);
		if (map.getSource(layerId)) map.removeSource(layerId);
	};
}

export function localAuthorityAt(
	map: MapInstance,
	point: MapMouseEvent["point"],
): SelectedLocalAuthority | undefined {
	if (!map.getLayer(layerId)) return undefined;
	const feature = map.queryRenderedFeatures(point, { layers: [layerId] })[0];
	const { code, name } = feature?.properties ?? {};
	if (typeof code !== "string") return undefined;
	return {
		type: "localAuthority",
		code,
		name: typeof name === "string" ? name : code,
		boundaryYear,
		data: null,
	};
}
