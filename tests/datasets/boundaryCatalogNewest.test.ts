import { BOUNDARY_CATALOG, BOUNDARY_TYPES } from "@uk-data-atlas/datasets";
import { newestBoundaryRelease } from "@uk-data-atlas/geography";
import { describe, expect, it } from "vitest";

/**
 * Where the catalogue's newest-first list and the shared resolver choose
 * differently. Each is served through an explicit year alias, so the list
 * order does not decide what is served.
 */
const KNOWN_DISAGREEMENTS: Record<string, string> = {
	// Same month; the list puts the England-and-Wales release first because
	// it covers the Wales-only one, while the id tie-break prefers `w-bgc`.
	"lsoa 2011": "2011-12-ew-bgc-v3",
};

/**
 * The catalogue cannot import geography, so it picks each year's asset by
 * walking its newest-first release list: the first listed release of a year
 * wins, before year aliases override it. This pins that pick to the shared
 * resolver, so a change to either order shows up here.
 */
describe("boundary catalogue order", () => {
	it.each(BOUNDARY_TYPES)(
		"%s lists the newest release of each year first",
		(type) => {
			const withAsset = BOUNDARY_CATALOG[type].releases.filter(
				(release) => release.asset,
			);
			for (const year of new Set(withAsset.map((r) => r.year))) {
				const ofYear = withAsset.filter((r) => r.year === year);
				const key = `${type} ${year}`;
				expect(ofYear[0]!.id, key).toBe(
					KNOWN_DISAGREEMENTS[key] ??
						newestBoundaryRelease(ofYear)?.id,
				);
			}
		},
	);

	it("still disagrees where it is recorded to", () => {
		for (const [key, listed] of Object.entries(KNOWN_DISAGREEMENTS)) {
			const [type, year] = key.split(" ") as [
				keyof typeof BOUNDARY_CATALOG,
				string,
			];
			const ofYear = BOUNDARY_CATALOG[type].releases.filter(
				(r) => r.asset && r.year === Number(year),
			);
			expect(ofYear[0]!.id).toBe(listed);
			expect(newestBoundaryRelease(ofYear)?.id).not.toBe(listed);
		}
	});
});
