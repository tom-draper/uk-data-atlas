import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { BoundaryRegistry } from "@uk-data-atlas/catalogue";
import { route } from "./boundRoute";
import { areaLookup, registry, testContext } from "./routeFixtures";

// An older release beside the fixture's, so `latest` has a choice to make.
const withOlder: BoundaryRegistry = {
	...registry,
	releases: [
		{ ...registry.releases[0]!, id: "2024-05-en-ward" },
		...registry.releases,
	],
};
const context = testContext({ boundaryRegistry: withOlder, areaLookup });
const get = (path: string) => route("GET", path, context);

test("reads latest as the geography's newest release and names the one read", () => {
	const area = get("/v1/areas/ward/latest/E05000001");
	assert.equal(area.status, 200);
	assert.equal(
		(area.body as { data: { boundaryRelease: string } }).data
			.boundaryRelease,
		"2025-01-en-ward",
	);
	assert.equal(
		area.headers?.["content-location"],
		"/v1/areas/ward/2025-01-en-ward/E05000001",
	);

	const history = get("/v1/areas/ward/latest/E05000001/history?limit=5");
	assert.equal(
		history.headers?.["content-location"],
		"/v1/areas/ward/2025-01-en-ward/E05000001/history?limit=5",
	);

	const release = get("/v1/boundary-releases/ward/latest");
	assert.equal(release.status, 200);
	assert.equal(
		release.headers?.["content-location"],
		"/v1/boundary-releases/ward/2025-01-en-ward",
	);
});

test("keeps what follows latest in its segment", () => {
	const join = route(
		"POST",
		"/v1/boundary-releases/ward/latest:join",
		context,
		{ contentType: "text/csv", text: "code,value\nE05000001,1\n" },
	);
	assert.equal(
		join.headers?.["content-location"],
		"/v1/boundary-releases/ward/2025-01-en-ward:join",
	);
});

test("refuses latest for a geography it does not hold", () => {
	const response = get("/v1/areas/parish/latest/E04000001");
	assert.equal(response.status, 404);
	assert.equal(
		(response.body as { code: string }).code,
		"unsupported_geography",
	);
});

test("takes a geography's only release as its latest, dated or not", () => {
	const only: BoundaryRegistry = {
		...registry,
		releases: [{ ...registry.releases[0]!, id: "2011-ni" }],
	};
	const response = route(
		"GET",
		"/v1/boundary-releases/ward/latest",
		testContext({ boundaryRegistry: only, areaLookup }),
	);
	assert.equal(response.status, 200);
	assert.equal(
		response.headers?.["content-location"],
		"/v1/boundary-releases/ward/2011-ni",
	);
});

test("uses registry dates to select latest for year-only release ids", () => {
	const dated: BoundaryRegistry = {
		...registry,
		releases: [
			{
				...registry.releases[0]!,
				id: "2021-ni",
				temporalCoverage: "2021",
			},
			{
				...registry.releases[0]!,
				id: "2022-sc-bfc",
				temporalCoverage: "2022",
			},
		],
	};
	const response = route(
		"GET",
		"/v1/boundary-releases/ward/latest",
		testContext({ boundaryRegistry: dated, areaLookup }),
	);
	assert.equal(response.status, 200);
	assert.equal(
		response.headers?.["content-location"],
		"/v1/boundary-releases/ward/2022-sc-bfc",
	);
});

test("will not guess the newest release when neither id nor metadata dates it", () => {
	const mixed: BoundaryRegistry = {
		...withOlder,
		releases: [
			...withOlder.releases,
			{
				...registry.releases[0]!,
				id: "undated-sc-bfc",
				temporalCoverage: undefined,
			},
		],
	};
	const response = route(
		"GET",
		"/v1/boundary-releases/ward/latest",
		testContext({ boundaryRegistry: mixed, areaLookup }),
	);
	assert.equal(response.status, 409);
	const body = response.body as {
		detail: string;
		choices: Array<{ id: string }>;
	};
	assert.match(body.detail, /undated-sc-bfc has no date/);
	assert.deepEqual(
		body.choices.map((choice) => choice.id),
		["2025-01-en-ward", "undated-sc-bfc"],
	);
});

describe("a planned release", () => {
	const planned = {
		...registry.releases[0]!,
		id: "2027-04-en-planned",
		title: "Wards, planned April 2027",
		temporalCoverage: "2027-04",
		status: "planned" as const,
		legislation: {
			title: "The Example (Structural Changes) Order 2026",
			instrument: "2026/264",
			url: "https://www.legislation.gov.uk/uksi/2026/264/contents/made",
			made: "2026-03-09",
			effective: "2027-04-01",
		},
	};
	const withPlanned = testContext({
		boundaryRegistry: {
			...withOlder,
			releases: [...withOlder.releases, planned],
		},
		areaLookup,
	});
	const read = (path: string, on = withPlanned) => route("GET", path, on);

	test("is never latest", () => {
		const response = read("/v1/boundary-releases/ward/latest");
		assert.equal(response.status, 200);
		assert.equal(
			response.headers?.["content-location"],
			"/v1/boundary-releases/ward/2025-01-en-ward",
		);
		const listed = read("/v1/boundaries").body as {
			data: { id: string; latestRelease: string }[];
		};
		assert.equal(
			listed.data.find(({ id }) => id === "ward")?.latestRelease,
			"2025-01-en-ward",
		);
	});

	test("is never resolved by date, however late", () => {
		for (const date of ["2027-04-01", "9999-12"]) {
			const response = read(
				`/v1/boundary-releases:resolve?geography=ward&date=${date}`,
			);
			assert.equal(response.status, 200);
			const { data } = response.body as {
				data: { selected: { id: string }; next: unknown };
			};
			assert.equal(data.selected.id, "2025-01-en-ward");
			assert.equal(data.next, null);
		}
	});

	test("is not latest even as a geography's only release", () => {
		const response = read(
			"/v1/boundary-releases/ward/latest",
			testContext({
				boundaryRegistry: { ...registry, releases: [planned] },
				areaLookup,
			}),
		);
		assert.equal(response.status, 404);
	});

	test("is listed by id with its status and the order it is drawn from", () => {
		const response = read("/v1/boundary-releases/ward/2027-04-en-planned");
		assert.equal(response.status, 200);
		assert.deepEqual(
			(
				response.body as {
					data: { status: string; legislation: unknown };
				}
			).data,
			{
				...(response.body as { data: object }).data,
				status: "planned",
				legislation: planned.legislation,
			},
		);
		const listed = read("/v1/boundary-releases").body as {
			data: { id: string; status?: string }[];
		};
		assert.equal(
			listed.data.find(({ id }) => id === planned.id)?.status,
			"planned",
		);
	});
});
