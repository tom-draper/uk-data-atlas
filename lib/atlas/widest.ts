import {
	type AtlasLocation,
	type AtlasMap,
	atlasLocationsFor,
	findAtlasLocation,
} from "@/lib/atlas/pages";
import { hasRankingFor } from "@/lib/atlas/rankingPages";

/** The UK, then its nations, by location slug. */
export const WIDEST_FIRST = [
	"united-kingdom",
	"england",
	"scotland",
	"wales",
	"northern-ireland",
];

/** The widest place a map covers: the UK, or else its one nation. */
export function widestLocation(map: AtlasMap): AtlasLocation {
	const covered = atlasLocationsFor(map);
	return WIDEST_FIRST.map((slug) =>
		covered.find((location) => location.slug === slug),
	).find((location) => location !== undefined)!;
}

/** The widest place with a page for a ranking, which must cover all of it. */
export const widestRanked = (map: AtlasMap) =>
	findAtlasLocation(
		WIDEST_FIRST.find((slug) => hasRankingFor(slug, map.slug)) ?? "",
	);
