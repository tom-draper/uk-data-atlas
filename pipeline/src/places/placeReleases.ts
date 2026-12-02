import { isPlannedRelease } from "@uk-data-atlas/geography";

/**
 * The releases of a geography that place profiles are built over, oldest id
 * first. A planned release is left out: its areas have no pages, and were it
 * listed it would end every district it merges, so a council still in office
 * would read as abolished.
 */
export const placeReleasesOf = (
	areaReleases: readonly { geography: string; boundaryRelease: string }[],
	geography: string,
): string[] =>
	areaReleases
		.filter(
			(release) =>
				release.geography === geography &&
				!isPlannedRelease(release.geography, release.boundaryRelease),
		)
		.map((release) => release.boundaryRelease)
		.sort();
