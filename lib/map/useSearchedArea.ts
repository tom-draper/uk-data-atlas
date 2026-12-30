import { useCallback, useEffect, useState } from "react";
import { viewForCouncil, type SearchedWard } from "@/lib/atlas/atlasPlaces";
import type { CodeMapper } from "@/lib/data/boundaries/codeMapper";
import { gazetteer } from "@/lib/data/gazetteer/static";
import type { MapManager } from "./manager/mapManager";

/**
 * Opens the map on a ward and selects it, or its council where the map draws
 * councils. The ward waits for its boundaries, as they may still be loading.
 */
export function useSearchedArea({
	mapManager,
	codeMapper,
	selectedLocation,
	onLocationClick,
	clearSelection,
	drawn,
}: {
	mapManager: MapManager | null;
	codeMapper: CodeMapper;
	selectedLocation: string;
	onLocationClick: (location: string) => void;
	clearSelection: () => void;
	/** The boundaries on the map, which change as they load. */
	drawn: unknown;
}) {
	const [waiting, setWaiting] = useState<
		(SearchedWard & { location: string }) | null
	>(null);

	useEffect(() => {
		if (!waiting || !mapManager) return;
		const { eventHandler } = mapManager;
		// Another place or area has been picked since.
		if (waiting.location !== selectedLocation || eventHandler.hasLockedArea)
			return setWaiting(null);
		const codesIn =
			(
				type: "ward" | "localAuthority",
				code: string,
				past: readonly string[] = [],
			) =>
			(year: number | undefined) => {
				const then =
					year && codeMapper.getCodeForYear(type, code, year);
				return [...(then ? [then] : []), code, ...past];
			};
		const { code, name, council, past } = waiting;
		if (
			eventHandler.selectArea(
				"ward",
				name,
				codesIn("ward", code, past),
			) ||
			eventHandler.selectArea(
				"localAuthority",
				gazetteer.get(council)?.name ?? name,
				codesIn("localAuthority", council),
			)
		)
			setWaiting(null);
	}, [waiting, mapManager, codeMapper, selectedLocation, drawn]);

	return useCallback(
		(ward: SearchedWard) => {
			const location =
				viewForCouncil(ward.council, selectedLocation) ??
				selectedLocation;
			clearSelection();
			if (location !== selectedLocation) onLocationClick(location);
			setWaiting({ ...ward, location });
		},
		[selectedLocation, clearSelection, onLocationClick],
	);
}
