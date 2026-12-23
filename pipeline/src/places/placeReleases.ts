import { isPlannedRelease } from "@uk-data-atlas/geography";

/**
 * The one release of built-up areas with pages: the areas the 2021 Census
 * published figures for. Each release redraws them all under new codes, so
 * pages for every release would repeat each town.
 */
const BUILT_UP_AREA_RELEASE = "2022-12-gb-bgg";

/**
 * The releases of a geography that place profiles are built over, oldest id
 * first. A planned release is left out: its areas have no pages, and were it
 * listed it would end every district it merges, so a council still in office
 * would read as abolished. Built-up areas are kept to one release.
 */
export const placeReleasesOf = (
	areaReleases: readonly { geography: string; boundaryRelease: string }[],
	geography: string,
): string[] =>
	areaReleases
		.filter(
			(release) =>
				release.geography === geography &&
				(geography !== "builtUpArea" ||
					release.boundaryRelease === BUILT_UP_AREA_RELEASE) &&
				!isPlannedRelease(release.geography, release.boundaryRelease),
		)
		.map((release) => release.boundaryRelease)
		.sort();

/**
 * Whether an area of a release with pages has one. Scottish built-up areas do
 * not: Scotland's own statistics are for the settlements it defines itself.
 */
export const hasPlacePage = (geography: string, code: string) =>
	geography !== "builtUpArea" || !code.startsWith("S");
