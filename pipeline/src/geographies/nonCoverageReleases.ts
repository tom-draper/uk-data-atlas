/**
 * Releases that are not a coverage: some of their edges lie on more than two
 * areas, as published. They are tiled from the geometry store like every other
 * release, each over-shared edge an arc of its own that every area on it
 * shares. Each value is the number of such edges, so a source that gains or
 * loses one fails the build rather than changing how it is drawn unnoticed.
 */
export const NON_COVERAGE_RELEASES: Readonly<Record<string, number>> = {
	"ward/2017-12-gb-bgc": 3,
	"lsoa/2001-12-ew-bgc": 91,
	"localEnterprisePartnership/2020-04-en-bgc": 416,
	"localEnterprisePartnership/2021-05-en-bgc": 1236,
	"localEnterprisePartnership/2022-12-en-bgc": 1236,
};
