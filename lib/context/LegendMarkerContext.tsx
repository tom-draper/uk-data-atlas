"use client";

import { createContext, useContext } from "react";

export type LegendMarker = {
	/** The clicked area, and its figure as text. */
	name: string;
	text: string;
	/** Its figure on the legend's scale. */
	value: number;
};

/** The clicked area, for the range bar to mark. */
export const LegendMarkerContext = createContext<LegendMarker | null>(null);

export const useLegendMarker = () => useContext(LegendMarkerContext);
