import { describe, expect, test } from "vitest";
import { releaseCovers } from "@uk-data-atlas/catalogue/place-profile";
import {
	hasPlacePage,
	placeReleasesOf,
} from "../../src/places/placeReleases.ts";

const areaReleases = [
	{ geography: "localAuthority", boundaryRelease: "2027-04-en-planned" },
	{ geography: "localAuthority", boundaryRelease: "2026-05-uk-bgc" },
	{ geography: "localAuthority", boundaryRelease: "2025-05-uk-bgc" },
	{ geography: "ward", boundaryRelease: "2026-05-uk-bgc" },
];

describe("the releases place profiles are built over", () => {
	test("leave out a planned release", () => {
		expect(placeReleasesOf(areaReleases, "localAuthority")).toEqual([
			"2025-05-uk-bgc",
			"2026-05-uk-bgc",
		]);
		expect(placeReleasesOf(areaReleases, "ward")).toEqual([
			"2026-05-uk-bgc",
		]);
	});

	test("so a district the planned release merges stays current", () => {
		// A profile is current when its last release is the newest release
		// covering its country; the planned release covers every English code.
		expect(releaseCovers("2027-04-en-planned", "E07000207")).toBe(true);
		const covering = placeReleasesOf(areaReleases, "localAuthority").filter(
			(release) => releaseCovers(release, "E07000207"),
		);
		expect(covering.at(-1)).toBe("2026-05-uk-bgc");
	});

	test("take one release of built-up areas", () => {
		const builtUpAreas = ["2011-12-ew-bgg", "2022-12-gb-bgg"].map(
			(boundaryRelease) => ({
				geography: "builtUpArea",
				boundaryRelease,
			}),
		);
		expect(placeReleasesOf(builtUpAreas, "builtUpArea")).toEqual([
			"2022-12-gb-bgg",
		]);
	});

	test("leave Scotland's built-up areas without pages", () => {
		expect(hasPlacePage("builtUpArea", "E63001314")).toBe(true);
		expect(hasPlacePage("builtUpArea", "S45000001")).toBe(false);
		expect(hasPlacePage("localAuthority", "S12000033")).toBe(true);
	});
});
