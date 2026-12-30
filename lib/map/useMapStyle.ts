import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { baseMapStyleUrl, type BaseMapStyle } from "@/lib/config/baseMapStyles";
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
		map.on("idle", handleStyleReady);

		if (appliedStyleId.current === styleId) {
			handleStyleReady();
		} else {
			appliedStyleId.current = styleId;
			map.setStyle(baseMapStyleUrl(styleId));
		}

		return () => {
			map.off("idle", handleStyleReady);
		};
	}, [mapReady, mapRef, styleId]);

	return loadedStyleId === styleId;
}
