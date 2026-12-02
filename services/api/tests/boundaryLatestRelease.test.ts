import assert from "node:assert/strict";
import { test } from "vitest";
import type { BoundaryRelease } from "@uk-data-atlas/geography";
import { listBoundaries } from "../src/boundaries/boundaryRoutes.ts";

const release = (
	geography: string,
	id: string,
	extra: Partial<BoundaryRelease> = {},
) =>
	({
		id,
		geography,
		title: id,
		coverage: { countries: ["E"] },
		...extra,
	}) as BoundaryRelease;

const deprecation = {
	deprecated: "2026-10-26",
	replacedBy: "2001-12-ew-bgc-v2",
	reason: "Thinned.",
};

// In registry order: by geography, then id descending.
const releases = [
	release("historicalConstituency", "2005-uk", { temporalCoverage: "2005" }),
	release("historicalConstituency", "1997-uk", {
		temporalCoverage: "1997/2001",
	}),
	release("lsoa", "2021-12-ew-bgc-v5"),
	release("lsoa", "2001-12-ew-bgc-v2"),
	release("lsoa", "2001-12-ew-bgc", { deprecation }),
	release("onlyDeprecated", "2001-12-ew-bgc", { deprecation }),
	release("ward", "2026-05-uk-bgc"),
	release("ward", "2025-05-uk-bgc-v2"),
	release("ward", "2025-05-uk-bgc"),
];

/** The latest release as the route chose it before newestBoundaryRelease. */
const previousLatest = (geography: string) => {
	const own = releases.filter((r) => r.geography === geography);
	return (own.find((r) => !r.deprecation) ?? own[0]!).id;
};

test("names the same latest release as registry order did", () => {
	const response = listBoundaries(
		{
			geographyResolver: { boundaryReleasesFor: () => releases },
		} as unknown as Parameters<typeof listBoundaries>[0],
		"sha256:registry",
	);
	const body = response.body as {
		data: { id: string; latestRelease: string }[];
	};
	assert.deepEqual(
		body.data.map(({ id, latestRelease }) => [id, latestRelease]),
		body.data.map(({ id }) => [id, previousLatest(id)]),
	);
	assert.deepEqual(
		Object.fromEntries(body.data.map((g) => [g.id, g.latestRelease])),
		{
			historicalConstituency: "2005-uk",
			lsoa: "2021-12-ew-bgc-v5",
			onlyDeprecated: "2001-12-ew-bgc",
			ward: "2026-05-uk-bgc",
		},
	);
});
