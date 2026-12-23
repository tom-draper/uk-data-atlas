import rankingPages from "@/public/data/datasets/ranking-pages.json";
import type { MapRanking } from "@/lib/atlas/rankings";

/** How many areas each place ranks on each map, by map then place slug. */
const PAGES = rankingPages as Record<string, Record<string, number>>;

/** The fewest areas a ranking page needs to be offered to search engines. */
const INDEXED_AREAS = 10;

/**
 * Whether search engines may index a ranking page. A page of only a few
 * areas is still there for readers, but is noindex and out of the sitemap.
 */
export const isIndexedRanking = (areas: number) => areas >= INDEXED_AREAS;

/** Whether a place has a page ranking its areas on a map. */
export const hasRankingFor = (locationSlug: string, mapSlug: string) =>
	PAGES[mapSlug]?.[locationSlug] !== undefined;

/** Every ranking page, as place and map slugs, with its count of areas. */
export const RANKING_PAGES = Object.entries(PAGES).flatMap(([map, places]) =>
	Object.entries(places).map(([location, areas]) => ({
		location,
		map,
		areas,
	})),
);

/** A map's ranked areas, read only when a page for it renders. */
export async function loadRanking(mapSlug: string): Promise<MapRanking> {
	const ranking = await import(
		`@/public/data/datasets/rankings/${mapSlug}.json`
	);
	return ranking.default as MapRanking;
}
