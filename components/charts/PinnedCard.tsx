"use client";

import type { ReactNode } from "react";
import { CompareLabel } from "@/components/charts/CompareMarker";
import { panelHeaderDetails } from "@/components/panels/PanelHeader";
import { usePanelContext } from "@/lib/context/PanelContext";
import { useIsDark } from "@/lib/context/ThemeContext";

/**
 * The card of the dataset on the map, held above the scrolling cards so the
 * hovered area's figure for it is always in view. Its title row also names the
 * clicked area the markers stand for, so nothing moves when they appear.
 */
export function PinnedCard({ children }: { children: ReactNode }) {
	const { comparedArea } = usePanelContext();
	const isDark = useIsDark();

	return (
		<div
			className={`shrink-0 space-y-2 border-b px-2.5 pt-2 pb-2.5 not-has-[[data-active=true]]:hidden ${isDark ? "border-white/10" : "border-gray-200/80"}`}
		>
			<div className="flex items-center justify-between gap-3">
				<h3
					className={`shrink-0 text-xs font-bold ${isDark ? "text-gray-200" : "text-gray-800"}`}
				>
					On the Map
				</h3>
				{comparedArea && (
					<CompareLabel>
						{panelHeaderDetails(null, comparedArea).title}
					</CompareLabel>
				)}
			</div>
			{children}
		</div>
	);
}
