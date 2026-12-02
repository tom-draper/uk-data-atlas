import { describe, expect, it } from "vitest";
import {
	compareReleasesNewestFirst,
	latestRelease,
	releasesOf,
} from "@/lib/fix/releases";
import type { BoundaryRelease } from "@/lib/fix/types";

const release = (
	geography: string,
	id: string,
	extra: Partial<BoundaryRelease> = {},
): BoundaryRelease => ({ id, geography, title: id, ...extra });

const releases = [
	release("ward", "2024-12-uk-bgc"),
	release("ward", "2026-05-uk-bgc"),
	release("ward", "2025-05-uk-bgc-v2"),
	release("ward", "2025-05-uk-bgc"),
	release("lad", "2023-05-uk-bgc"),
	release("lad", "2023-05-uk-bgc-v2"),
	release("country", "2022-sc-bfc", { temporalCoverage: "2022-12" }),
	release("country", "2022-06-uk-bgc"),
	release("historicalConstituency", "1997-uk", {
		temporalCoverage: "1997/2001",
	}),
	release("historicalConstituency", "2005-uk", { temporalCoverage: "2005" }),
	release("lsoa", "2021-12-ew-bgc-v5"),
	release("lsoa", "2031-12-ew-bgc", {
		deprecation: {
			deprecated: "2026-10-26",
			replacedBy: "2021-12-ew-bgc-v5",
			reason: "Withdrawn.",
		},
	}),
];

/** latestRelease as it was: the head of the releaseDate-ordered list. */
const previousLatest = (geography: string) =>
	releases
		.filter((r) => r.geography === geography)
		.sort((a, b) => compareReleasesNewestFirst(a.id, b.id))[0]?.id;

describe("latestRelease", () => {
	it.each(["ward", "lad", "historicalConstituency", "lsoa", "parish"])(
		"chooses what the releaseDate order chose for %s",
		(geography) => {
			expect(latestRelease(releases, geography)?.boundaryRelease).toBe(
				previousLatest(geography),
			);
		},
	);

	it("dates a year-only id by its coverage, where releaseDate used January", () => {
		// releaseDate reads 2022-sc-bfc as 2022-01, so it lost to June 2022.
		expect(previousLatest("country")).toBe("2022-06-uk-bgc");
		expect(latestRelease(releases, "country")?.boundaryRelease).toBe(
			"2022-sc-bfc",
		);
	});
});

describe("a planned release", () => {
	const withPlanned = [
		...releases,
		release("lad", "2027-04-en-planned", {
			status: "planned",
			temporalCoverage: "2027-04",
		}),
	];

	it("is never the release update moves codes to", () => {
		expect(latestRelease(withPlanned, "lad")?.boundaryRelease).toBe(
			"2023-05-uk-bgc-v2",
		);
		expect(
			latestRelease(
				[release("lad", "2027-04-en-planned", { status: "planned" })],
				"lad",
			),
		).toBeNull();
	});

	it("is not offered as a release to check a file against", () => {
		expect(releasesOf(withPlanned, "lad").map(({ id }) => id)).toEqual([
			"2023-05-uk-bgc-v2",
			"2023-05-uk-bgc",
		]);
	});
});
