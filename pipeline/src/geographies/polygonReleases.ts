/**
 * Releases that are not a coverage: some of their edges lie on more than two
 * areas, so the shared-arc tiler refuses them. They are drawn instead from
 * polygons simplified by the `boundaries` stage, overlaps and all. Each value
 * is the number of such edges, so a source that gains or loses one fails the
 * build rather than changing how it is drawn unnoticed.
 */
export const COMPILED_POLYGON_RELEASES: Readonly<Record<string, number>> = {
	"ward/2017-12-gb-bgc": 3,
	"lsoa/2001-12-ew-bgc": 91,
};
