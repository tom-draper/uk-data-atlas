import type { ColorTheme, MapOptions } from "@/lib/types/mapOptions";
import type { BaseMapStyle } from "@/lib/config/baseMapStyles";
import type { MapOptionsChangeHandler, VisibilityToggle } from "./types";

export function useMapOptionsControls(
	mapOptions: MapOptions,
	onMapOptionsChange: MapOptionsChangeHandler,
) {
	const updateVisibility = (options: Partial<MapOptions["visibility"]>) => {
		onMapOptionsChange("visibility", options);
	};

	return {
		selectedTheme: mapOptions.theme.id,
		selectedBaseStyle: mapOptions.baseStyle.id,
		visibility: mapOptions.visibility,
		selectTheme: (themeId: ColorTheme) => {
			onMapOptionsChange("theme", { id: themeId });
		},
		selectBaseStyle: (styleId: BaseMapStyle["id"]) => {
			onMapOptionsChange("baseStyle", { id: styleId });
		},
		toggleVisibility: (option: VisibilityToggle) =>
			updateVisibility({ [option]: !mapOptions.visibility[option] }),
		changeOpacity: (percent: number) =>
			updateVisibility({ overlayOpacity: percent / 100 }),
	};
}
