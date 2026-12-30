import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { baseMapStyleUrl, type BaseMapStyle } from "@/lib/config/baseMapStyles";
import { switchBaseStyle } from "@/lib/map/switchBaseStyle";
import type { MapInstance } from "@/lib/types/mapInstance";

/**
 * Applies base-style changes and reports when the active style is ready. The
 * map is created with the style of the first render.
 */
export function useMapStyle(
	mapRef: RefObject<MapInstance | null>,
	mapReady: boolean,
	styleId: BaseMapStyle["id"],
): boolean {
	const [loadedStyleId, setLoadedStyleId] = useState<
		BaseMapStyle["id"] | null
	>(null);
	const appliedStyleId = useRef(styleId);

	useEffect(() => {
		const map = mapRef.current;
		if (!map || !mapReady) return;

		// Stop listening once this style is ready: the map goes idle after
		// every repaint, hover highlights included, and each call would queue
		// a blocking update ahead of the chart pane's hover render.
		const handleStyleReady = () => {
			if (!map.isStyleLoaded()) return;
			map.off("idle", handleStyleReady);
			setLoadedStyleId(styleId);
		};
		if (appliedStyleId.current === styleId) {
			map.on("idle", handleStyleReady);
			handleStyleReady();
			return () => {
				map.off("idle", handleStyleReady);
			};
		}

		return switchBaseStyle(map, baseMapStyleUrl(styleId), {
			onChange: () => {
				appliedStyleId.current = styleId;
				// Changing back before this style is ready must still redraw.
				setLoadedStyleId(null);
			},
			onIdle: handleStyleReady,
		});
	}, [mapReady, mapRef, styleId]);

	return loadedStyleId === styleId;
}
