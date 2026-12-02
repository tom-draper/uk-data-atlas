import { describe, expect, it } from "vitest";
import {
	latestReleaseForGeography,
	releaseYears,
	releasesForGeography,
	type BoundaryRelease,
	type Catalogue,
} from "@/lib/docs/catalogue";

const release = (
	id: string,
	extra: Partial<BoundaryRelease> = {},
): BoundaryRelease => ({
	id,
	geography: "localAuthority",
	title: id,
	coverage: { countries: ["GB-ENG"] },
	source: { publisher: "ONS" },
	...extra,
});

const catalogue = {
	releases: [
		release("2025-05-uk-bgc"),
		release("2026-05-uk-bgc"),
		release("2027-04-en-planned", {
			status: "planned",
			temporalCoverage: "2027-04",
		}),
	],
} as Catalogue;

describe("a planned release in the docs", () => {
	it("is not listed among a geography's releases", () => {
		const releases = releasesForGeography(catalogue, "localAuthority");
		expect(releases.map(({ id }) => id)).toEqual([
			"2026-05-uk-bgc",
			"2025-05-uk-bgc",
		]);
		expect(releaseYears(releases)).toBe("2025 to 2026");
	});

	it("is never shown as a geography's current release", () => {
		expect(latestReleaseForGeography(catalogue, "localAuthority")?.id).toBe(
			"2026-05-uk-bgc",
		);
	});
});
