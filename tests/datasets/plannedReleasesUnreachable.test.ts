import { BOUNDARY_CATALOG, BOUNDARY_TYPES } from "@uk-data-atlas/datasets";
import {
	ATLAS_BOUNDARY_VINTAGES,
	PLANNED_BOUNDARY_RELEASES,
} from "@uk-data-atlas/geography";
import { describe, expect, it } from "vitest";

/**
 * The map, the gazetteer and the atlas's lookups draw from these static
 * tables, not from the registry, so a planned release stays out of them only
 * as long as nobody lists it. These hold that line: listing one would make it
 * the boundary drawn (or the newest council release) for its year.
 */
const planned = new Set(PLANNED_BOUNDARY_RELEASES.map(({ id }) => id));

describe("the static boundary tables", () => {
	it("hold a planned release", () => {
		expect(planned.size).toBeGreaterThan(0);
	});

	it("never list a planned release among the atlas's vintages", () => {
		for (const vintages of Object.values(ATLAS_BOUNDARY_VINTAGES))
			for (const id of Object.values(vintages))
				expect(planned.has(id)).toBe(false);
	});

	it("never list a planned release in the boundary catalogue", () => {
		for (const type of BOUNDARY_TYPES) {
			const family = BOUNDARY_CATALOG[type];
			for (const release of family.releases) {
				expect(planned.has(release.id)).toBe(false);
				expect(release.asset ?? "").not.toContain("planned");
			}
			for (const asset of Object.values(family.vintages))
				expect(String(asset)).not.toContain("planned");
		}
	});
});
