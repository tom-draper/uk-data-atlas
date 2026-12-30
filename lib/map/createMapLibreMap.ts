import "maplibre-gl/dist/maplibre-gl.css";
import { adaptMapPopup } from "@/lib/map/popup";
import type { MapInstance, MapPopupOptions } from "@/lib/types/mapInstance";
import { Map as MapLibreMap, Popup } from "./maplibre";
import { mapPadding } from "./mapPadding";
import type { MapInitializationOptions } from "./options";

export function createMapLibreMap(
	container: HTMLElement,
	{ style, center, zoom, maxBounds, initialBounds }: MapInitializationOptions,
): MapInstance {
	const engine = new MapLibreMap({
		container,
		style,
		...(initialBounds
			? {
					bounds: initialBounds,
					fitBoundsOptions: { padding: mapPadding(container) },
				}
			: { center, zoom }),
		maxBounds,
		canvasContextAttributes: { preserveDrawingBuffer: true },
	});
	return Object.assign(engine, {
		createPopup: (options?: MapPopupOptions) => {
			const popup = new Popup(options);
			return adaptMapPopup(popup, () => {
				popup.addTo(engine);
			});
		},
	});
}
