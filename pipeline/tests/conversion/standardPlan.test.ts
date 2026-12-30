import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "vitest";
import type { PlanEntry } from "../../src/conversion/convertedPlan.ts";
import type { Step } from "../../src/conversion/crosswalkSteps.ts";
import type { Resolver } from "../../src/conversion/pinnedRoutes.ts";
import type { Hop, Route } from "../../src/conversion/routes.ts";
import type { ConversionRule, MeasureRow } from "../../src/conversion/rules.ts";
import {
	bestRoute,
	MAX_ROUTE_HOPS,
	plannedReleases,
	STANDARD_RELEASES,
	planStandardReleases,
} from "../../src/conversion/standardPlan.ts";

const hop = (id: number, from: number, to: number, exact: boolean): Hop => ({
	fromRelease: from,
	toRelease: to,
	crosswalks: [id],
	reversed: false,
	exact,
});

const byMethod = (made: Hop) => !made.exact;
/** Every route fills as much as the next, unless it is listed. */
const judged = (
	splits: (made: Hop) => boolean = byMethod,
	filled = new Map<Route, number>(),
) => ({ splits, fills: (route: Route) => filled.get(route) ?? 1 });

test("the best route splits least, then is shortest, then sorts by key", () => {
	const splitting: Route = [hop(1, 1, 3, false)];
	const exactLong: Route = [hop(2, 1, 2, true), hop(3, 2, 3, true)];
	const exactLongTie: Route = [hop(2, 1, 2, true), hop(4, 2, 3, true)];
	assert.equal(
		bestRoute([splitting, exactLongTie, exactLong], judged()),
		exactLong,
	);
	assert.equal(bestRoute([exactLongTie, exactLong], judged()), exactLong);
	assert.equal(bestRoute([], judged()), undefined);
});

test("the best route avoids a best-fit lookup wherever it can", () => {
	const throughLookup: Route = [
		{ ...hop(1, 1, 2, false), bestFit: true },
		hop(2, 2, 3, true),
	];
	const around: Route = [
		hop(3, 1, 4, false),
		hop(4, 4, 5, true),
		hop(5, 5, 3, false),
	];
	assert.equal(bestRoute([throughLookup, around], judged()), around);
	assert.equal(bestRoute([throughLookup], judged()), throughLookup);
});

test("the best route fills the most areas before it splits the least", () => {
	const whole: Route = [hop(1, 1, 3, true)];
	const further: Route = [hop(2, 1, 2, false), hop(3, 2, 3, true)];
	const filled = new Map([
		[whole, 170],
		[further, 218],
	]);
	assert.equal(
		bestRoute([whole, further], judged(byMethod, filled)),
		further,
	);
});

test("a best-fit lookup is avoided even where it fills more areas", () => {
	const lookup: Route = [{ ...hop(1, 1, 3, false), bestFit: true }];
	const around: Route = [hop(2, 1, 2, false), hop(3, 2, 3, false)];
	const filled = new Map([
		[lookup, 218],
		[around, 170],
	]);
	assert.equal(bestRoute([lookup, around], judged(byMethod, filled)), around);
});

test("a hop that could split but carries every area whole costs the route nothing", () => {
	const whole = hop(1, 1, 2, false);
	const throughWhole: Route = [whole, hop(2, 2, 3, false)];
	const shorter: Route = [hop(3, 1, 3, false)];
	const throughSplits: Route = [hop(4, 1, 4, false), hop(5, 4, 3, false)];
	const splits = (made: Hop) => byMethod(made) && made !== whole;
	assert.equal(
		bestRoute([throughSplits, throughWhole], judged(splits)),
		throughWhole,
	);
	assert.equal(bestRoute([throughWhole, shorter], judged(splits)), shorter);
});

const releases = new Map([
	[1, { id: 1, geography: "localAuthority", release: "2024-05" }],
	[2, { id: 2, geography: "localAuthority", release: "2026-05" }],
	[3, { id: 3, geography: "ward", release: "2026-05" }],
]);
const routesBetween = new Map<string, Route[]>([
	["1>2", [[hop(10, 1, 2, true)]]],
	["2>3", []],
	["1>3", []],
]);
const missing = (blocked: number): Step =>
	({
		blocked: new Map(
			Array.from({ length: blocked }, (_, i) => [
				i,
				{ reason: "no-weight", targets: [] },
			]),
		),
	}) as unknown as Step;
const basesAsked: string[] = [];
const resolver = {
	releaseId: (key: string) =>
		[...releases.values()].find(
			(r) => `${r.geography}:${r.release}` === key,
		)!.id,
	crosswalkId: () => 10,
	router: {
		release: (id: number) => releases.get(id)!,
		crosswalk: () => ({ slug: "la-2024-05-to-2026-05" }),
		routes: (from: number, to: number) =>
			routesBetween.get(`${from}>${to}`) ?? [],
		fewestHops: (from: number, to: number) =>
			routesBetween.get(`${from}>${to}`)?.[0]?.length,
		hop: () => hop(10, 1, 2, true),
		splits: byMethod,
		step: (_hop: Hop, basis: string) => {
			basesAsked.push(basis);
			return missing(basis === "households" ? 2 : 0);
		},
	},
} as unknown as Resolver;

const measure = (id: number, slug: string): MeasureRow => ({
	id,
	slug,
	unit: "count",
	statistic: "count",
	aggregation: "sum",
	numerator: null,
	denominator: null,
	weight: null,
});
const sum: ConversionRule = { rule: "sum", splitBasis: null, reason: "" };
const measures = new Map([
	["people", { measure: measure(1, "people"), rule: sum }],
	["households", { measure: measure(2, "households"), rule: sum }],
	[
		"rank",
		{
			measure: measure(3, "rank"),
			rule: { rule: "refuse", reason: "ordinal" } as ConversionRule,
		},
	],
]);

const database = new DatabaseSync(":memory:");
database.exec(`
	CREATE TABLE dataset (id INTEGER PRIMARY KEY, slug TEXT);
	CREATE TABLE measure (id INTEGER PRIMARY KEY, slug TEXT);
	CREATE TABLE series (id INTEGER PRIMARY KEY, dataset_id INTEGER, measure_id INTEGER, release_id INTEGER, method TEXT);
	CREATE TABLE observation (series_id INTEGER, area_version_id INTEGER, period_id INTEGER);
	INSERT INTO dataset VALUES (1, 'census');
	INSERT INTO measure VALUES (1, 'people'), (2, 'households'), (3, 'rank');
	INSERT INTO series (dataset_id, measure_id, release_id, method) VALUES
		(1, 1, 1, 'published'), (1, 1, 1, 'published'),
		(1, 2, 1, 'published'), (1, 3, 1, 'published'),
		(1, 1, 2, 'published'),
		(1, 1, 1, 'converted');
`);

const standard = ["localAuthority:2026-05", "ward:2026-05"];

test("each standard release a series is not on gets an entry or a recorded skip", () => {
	const plan = planStandardReleases(
		database,
		resolver,
		measures,
		[],
		standard,
	);
	assert.deepEqual(
		plan.entries.map((entry) => entry.id),
		[
			"census/households@localAuthority:2024-05>localAuthority:2026-05",
			"census/people@localAuthority:2024-05>localAuthority:2026-05",
		],
	);
	assert.deepEqual(
		plan.skips.map(
			({ measure, source, target, reason, series }) =>
				`${measure} ${source} > ${target} ${reason} ${series}`,
		),
		[
			"households localAuthority:2024-05 > ward:2026-05 no-route 1",
			"people localAuthority:2024-05 > ward:2026-05 no-route 2",
			"people localAuthority:2026-05 > ward:2026-05 no-route 1",
			"rank localAuthority:2024-05 > localAuthority:2026-05 refused-measure 1",
			"rank localAuthority:2024-05 > ward:2026-05 refused-measure 1",
		],
	);
});

const residualPlan = (wardAreas: number) => {
	const held = new DatabaseSync(":memory:");
	held.exec(`
		CREATE TABLE dataset (id INTEGER PRIMARY KEY, slug TEXT);
		CREATE TABLE measure (id INTEGER PRIMARY KEY, slug TEXT);
		CREATE TABLE series (id INTEGER PRIMARY KEY, dataset_id INTEGER, measure_id INTEGER, release_id INTEGER, method TEXT);
		CREATE TABLE observation (series_id INTEGER, area_version_id INTEGER, period_id INTEGER);
		INSERT INTO dataset VALUES (1, 'health');
		INSERT INTO measure VALUES (1, 'people');
		INSERT INTO series VALUES (1, 1, 1, 3, 'published'), (2, 1, 1, 1, 'published');
		INSERT INTO observation VALUES (2, 1, 1), (2, 2, 1);
	`);
	const insert = held.prepare("INSERT INTO observation VALUES (1, ?, 1)");
	for (let area = 0; area < wardAreas; area++) insert.run(area);
	return planStandardReleases(
		held,
		resolver,
		measures,
		[],
		["localAuthority:2026-05"],
	);
};

test("the few areas left over from a larger release with no route are skipped as residual", () => {
	const plan = residualPlan(40);
	assert.deepEqual(plan.entries, []);
	assert.deepEqual(
		plan.skips.map(({ source, reason }) => `${source} ${reason}`),
		["localAuthority:2024-05 residual", "ward:2026-05 no-route"],
	);
});

test("a release that is not a small share of the one with no route is converted", () => {
	const plan = residualPlan(20);
	assert.deepEqual(
		plan.entries.map((entry) => entry.id),
		["health/people@localAuthority:2024-05>localAuthority:2026-05"],
	);
});

test("a measure's basis follows its subject, and falls back where its weights are missing", () => {
	const plan = planStandardReleases(
		database,
		resolver,
		measures,
		[],
		standard,
	);
	const basisOf = (slug: string) =>
		plan.entries.find((entry) => entry.source.measure === slug)!.basis;
	assert.equal(basisOf("people"), "population");
	// Households has no weights on its own basis in this route.
	assert.equal(basisOf("households"), "population");
});

test("a pinned entry replaces the generated one for its source and target", () => {
	const pinned: PlanEntry = {
		id: "census/people>la",
		source: {
			dataset: "census",
			measure: "people",
			release: "localAuthority:2024-05",
		},
		target: "localAuthority:2026-05",
		route: [{ crosswalks: ["pinned"] }],
		members: /sex=all$/,
		note: "Pinned.",
	};
	const plan = planStandardReleases(
		database,
		resolver,
		measures,
		[pinned],
		standard,
	);
	const entry = plan.entries.find((e) => e.id === pinned.id)!;
	assert.deepEqual(entry.route, pinned.route);
	assert.equal(entry.note, "Pinned.");
	assert.equal(
		plan.entries.filter((e) => e.source.measure === "people").length,
		1,
	);
});

test("the planned releases are read from the atlas, and none is standard", () => {
	const held = new DatabaseSync(":memory:");
	held.exec(`
		CREATE TABLE area_release (id INTEGER PRIMARY KEY, geography TEXT, release TEXT, planned INTEGER);
		INSERT INTO area_release VALUES
			(1, 'localAuthority', '2026-05-uk-bgc', 0),
			(2, 'localAuthority', '2027-04-en-planned', 1),
			(3, 'ward', '2026-05-uk-bgc', 0);
	`);
	assert.deepEqual(plannedReleases(held), [
		"localAuthority:2027-04-en-planned",
	]);
	for (const release of plannedReleases(held))
		assert.ok(!(STANDARD_RELEASES as readonly string[]).includes(release));
});

test("a planned target is offered like a standard one, and a measure with no route to it is a gap", () => {
	const plan = planStandardReleases(
		database,
		resolver,
		measures,
		[],
		["ward:2026-05"],
	);
	// The wards stand in for the planned councils: the fixture has no route
	// to them, as a measure published for counties alone has none.
	assert.deepEqual(plan.entries, []);
	assert.deepEqual(
		[...new Set(plan.skips.map(({ reason }) => reason))].sort(),
		["no-route", "refused-measure"],
	);
});

test("a planned target may take hops beyond the standard limit", () => {
	const limits: number[] = [];
	const counting = {
		...resolver,
		router: {
			...resolver.router,
			routes: (from: number, to: number, maxHops: number) => {
				limits.push(maxHops);
				return resolver.router.routes(from, to, maxHops);
			},
		},
	} as unknown as Resolver;
	planStandardReleases(database, counting, measures, [], ["ward:2026-05"]);
	const standard = Math.max(...limits);
	limits.length = 0;
	planStandardReleases(database, counting, measures, [], ["ward:2026-05"], 1);
	assert.equal(Math.max(...limits), standard + 1);
});

test("a release whose shortest chain is long is allowed one more hop than that", () => {
	const limits = new Map<string, number>();
	const far = MAX_ROUTE_HOPS + 3;
	const long = {
		...resolver,
		router: {
			...resolver.router,
			fewestHops: (from: number, to: number) =>
				from === 1 && to === 3 ? far : 1,
			routes: (from: number, to: number, maxHops: number) => {
				limits.set(`${from}>${to}`, maxHops);
				return [];
			},
		},
	} as unknown as Resolver;
	planStandardReleases(database, long, measures, [], standard);
	assert.equal(limits.get("1>3"), far + 1);
	assert.equal(limits.get("1>2"), MAX_ROUTE_HOPS);
	planStandardReleases(database, long, measures, [], standard, 1);
	assert.equal(limits.get("1>3"), far + 2);
});

test("a release no chain reaches is skipped without walking routes", () => {
	const walked: string[] = [];
	const unreached = {
		...resolver,
		router: {
			...resolver.router,
			fewestHops: () => undefined,
			routes: (from: number, to: number) => {
				walked.push(`${from}>${to}`);
				return [];
			},
		},
	} as unknown as Resolver;
	const plan = planStandardReleases(
		database,
		unreached,
		measures,
		[],
		standard,
	);
	assert.deepEqual(walked, []);
	assert.deepEqual(plan.entries, []);
	assert.ok(plan.skips.some(({ reason }) => reason === "no-route"));
});
