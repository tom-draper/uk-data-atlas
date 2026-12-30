"use client";

import { usePanelContext } from "@/lib/context/PanelContext";
import { useIsDark } from "@/lib/context/ThemeContext";

/**
 * The whole place's figure under the hovered area's, on the pinned card. It
 * keeps its line when there is nothing to say, so the card never changes height.
 */
export function PlaceFigure({ value }: { value: string | null | undefined }) {
	const { selectedArea, selectedLocation } = usePanelContext();
	const isDark = useIsDark();
	return (
		<p
			className={`h-4 truncate text-[11px] leading-4 ${isDark ? "text-gray-400" : "text-gray-500"}`}
		>
			{selectedArea && selectedLocation && value
				? `${selectedLocation} ${value}`
				: null}
		</p>
	);
}
