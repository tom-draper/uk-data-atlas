import { useCallback, useMemo, useState, useTransition } from "react";
import type { SelectedArea } from "@lib/types";

interface UseInteractionHandlersParams {
	setSelectedLocation: (location: string) => void;
}

const isSameArea = (left: SelectedArea, right: SelectedArea) =>
	left.type === right.type && left.code === right.code;

/**
 * The areas the pointer is on and was last clicked on. A clicked area is kept
 * while others are hovered over, so the two can be compared.
 */
export function useInteractionHandlers({
	setSelectedLocation,
}: UseInteractionHandlersParams) {
	const [hoveredArea, setHoveredArea] = useState<SelectedArea | null>(null);
	const [clickedArea, setClickedArea] = useState<SelectedArea | null>(null);
	const [, startTransition] = useTransition();

	const onAreaHover = useCallback(
		(area: SelectedArea | null) =>
			startTransition(() => setHoveredArea(area)),
		[startTransition],
	);

	const onAreaClick = useCallback(
		(area: SelectedArea) =>
			startTransition(() =>
				setClickedArea((clicked) =>
					clicked && isSameArea(clicked, area) ? null : area,
				),
			),
		[startTransition],
	);

	const clearAreaLock = useCallback(
		() =>
			startTransition(() => {
				setHoveredArea(null);
				setClickedArea(null);
			}),
		[startTransition],
	);

	const onLocationChange = useCallback(
		(location: string) => {
			clearAreaLock();
			setSelectedLocation(location);
		},
		[clearAreaLock, setSelectedLocation],
	);

	const handlers = useMemo(
		() => ({ onAreaHover, onAreaClick, onLocationChange, clearAreaLock }),
		[onAreaHover, onAreaClick, onLocationChange, clearAreaLock],
	);
	return {
		handlers,
		hoveredArea,
		/** The clicked area, whatever the pointer is over. */
		clickedArea,
		/** The area the panels show: the hovered one, else the clicked one. */
		selectedArea: hoveredArea ?? clickedArea,
		/** The clicked area, while another is hovered over. */
		comparedArea:
			clickedArea && hoveredArea && !isSameArea(clickedArea, hoveredArea)
				? clickedArea
				: null,
	};
}
