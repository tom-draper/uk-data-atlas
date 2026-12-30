"use client";

import type { ReactNode } from "react";
import { PinnedCardContext } from "@/components/charts/CardPlacementContext";

/**
 * The card of the dataset on the map, held above the scrolling cards so the
 * hovered area's figure for it is always in view.
 */
export function PinnedCard({ children }: { children: ReactNode }) {
	return (
		<div className="shrink-0 px-3 pb-3 not-has-[[data-active=true]]:hidden">
			<PinnedCardContext value>{children}</PinnedCardContext>
		</div>
	);
}
