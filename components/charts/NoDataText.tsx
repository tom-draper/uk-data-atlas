"use client";

import { usePanelContext } from "@/lib/context/PanelContext";

/**
 * The empty state of a chart: says when the selected area is empty because
 * the map's converted boundaries hold no value for it, not because the data
 * has none.
 */
export default function NoDataText() {
	const { unconvertedArea } = usePanelContext();
	return unconvertedArea
		? "Can't be converted onto these boundaries"
		: "No data available";
}
