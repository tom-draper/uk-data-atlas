import type { MapInstance } from "@/lib/types/mapInstance";

/**
 * Moves the map to another base style, and returns how to stop. The map can go
 * idle on its old style while the new one downloads, and anything drawn then is
 * lost in the change. So the style is downloaded first, and `onIdle` only hears
 * what follows the change.
 */
export function switchBaseStyle(
	map: Pick<MapInstance, "setStyle" | "on" | "off">,
	url: string,
	{ onChange, onIdle }: { onChange: () => void; onIdle: () => void },
): () => void {
	let cancelled = false;
	void (async () => {
		try {
			const response = await fetch(url);
			if (!response.ok)
				throw new Error(`Base map style: ${response.status}`);
			const style = await response.json();
			if (cancelled) return;
			onChange();
			map.setStyle(style);
			map.on("idle", onIdle);
		} catch (error) {
			console.error("Failed to load the base map", error);
		}
	})();
	return () => {
		cancelled = true;
		map.off("idle", onIdle);
	};
}
