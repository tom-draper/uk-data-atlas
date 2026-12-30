import type { ActiveViz } from "@/lib/types";
import {
	atlasLocationNamed,
	atlasMapCovers,
	atlasMapFor,
	atlasVizFor,
	findAtlasMap,
} from "./pages";
import { visualizationRefFromActiveViz } from "./visualization";

/** The maps people look for most, by map slug, under a short name. */
const QUICK_MAPS: ReadonlyArray<readonly [slug: string, label: string]> = [
	["house-price", "House price"],
	["income", "Income"],
	["general-election", "Elections"],
	["life-expectancy", "Life expectancy"],
	["population-density", "Population"],
	["claimant-count", "Claimants"],
	["crime", "Crime"],
	["broadband", "Broadband"],
];

export type QuickMap = {
	slug: string;
	label: string;
	viz: ActiveViz;
	/** Whether it is the map shown, whatever its period. */
	current: boolean;
};

/**
 * The maps offered beside a location's figure: the usual ones that cover it,
 * after the one shown when that is not among them.
 */
export function quickMaps(locationName: string, shown: ActiveViz): QuickMap[] {
	const location = atlasLocationNamed(locationName);
	const reference = visualizationRefFromActiveViz(shown);
	const shownMap =
		reference && atlasMapFor(reference.dataset, reference.view);
	const maps = QUICK_MAPS.flatMap(([slug, label]) => {
		const map = findAtlasMap(slug);
		const current = map !== undefined && map === shownMap;
		if (!map || !(current || !location || atlasMapCovers(map, location)))
			return [];
		return { slug, label, viz: atlasVizFor(map), current };
	});
	if (!shownMap || maps.some(({ current }) => current)) return maps;
	return [
		{
			slug: shownMap.slug,
			label: shownMap.name,
			viz: shown,
			current: true,
		},
		...maps,
	];
}
