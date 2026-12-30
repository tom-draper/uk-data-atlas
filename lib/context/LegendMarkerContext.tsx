"use client";

import { createContext, useContext } from "react";

/** The clicked area's figure on the legend's scale, for the range bar to mark. */
export const LegendMarkerContext = createContext<number | null>(null);

export const useLegendMarker = () => useContext(LegendMarkerContext);
