import { createContext, use } from "react";
import type { SelectedArea } from "@lib/types";

interface PanelContextValue {
	selectedArea: SelectedArea | null;
	/** The clicked area while another is hovered. */
	comparedArea?: SelectedArea | null;
	selectedLocation: string | null;
	/** True while the map draws a converted boundary set, not the published one. */
	converted?: boolean;
	/**
	 * The share of the selected area's converted figures that is estimated,
	 * 0 to 1, where the map draws a converted view holding that area.
	 */
	estimatedShare?: number;
	/**
	 * True where the map draws a converted view that holds no value for the
	 * selected area: its source areas cross the area's boundary.
	 */
	unconvertedArea?: boolean;
}

export const PanelContext = createContext<PanelContextValue>({
	selectedArea: null,
	selectedLocation: null,
});

export const usePanelContext = () => use(PanelContext);
