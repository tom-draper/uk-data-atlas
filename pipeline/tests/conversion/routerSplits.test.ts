import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "vitest";
import { createRouter } from "../../src/conversion/routes.ts";

/**
 * One population overlap from release 1 to each other release: 2 takes every
 * area whole, 3 splits one, 4 loses a tenth of one, 5 has no weight for one.
 * Release 6 is reached by containment, and 7 by a membership lookup. Release 8
 * contains one of the two areas of release 3.
 */
const database = new DatabaseSync(":memory:");
database.exec(`
	CREATE TABLE area_release (id INTEGER PRIMARY KEY, geography TEXT, release TEXT);
	CREATE TABLE area_version (id INTEGER PRIMARY KEY, release_id INTEGER);
	CREATE TABLE crosswalk (id INTEGER PRIMARY KEY, slug TEXT, method TEXT, purpose TEXT, from_release_id INTEGER, to_release_id INTEGER);
	CREATE TABLE crosswalk_edge (crosswalk_id INTEGER, from_version_id INTEGER, to_version_id INTEGER, change INTEGER, relation INTEGER);
	CREATE TABLE crosswalk_weight (crosswalk_id INTEGER, from_version_id INTEGER, to_version_id INTEGER, basis_id TEXT, weight REAL, source_share REAL);
	CREATE TABLE crosswalk_source (crosswalk_id INTEGER, from_version_id INTEGER, coverage REAL);
	INSERT INTO area_release VALUES
		(1, 'constituency', 'a'), (2, 'constituency', 'b'),
		(3, 'constituency', 'c'), (4, 'constituency', 'd'),
		(5, 'constituency', 'e'), (6, 'constituency', 'f'),
		(7, 'constituency', 'g'), (8, 'constituency', 'h');
	INSERT INTO area_version VALUES
		(10, 1), (11, 1), (30, 3), (31, 3), (60, 6), (61, 6);
	INSERT INTO crosswalk VALUES
		(2, 'whole', 'population-overlap', NULL, 1, 2),
		(3, 'split', 'population-overlap', NULL, 1, 3),
		(4, 'pruned', 'population-overlap', NULL, 1, 4),
		(5, 'unweighted', 'population-overlap', NULL, 1, 5),
		(6, 'contained', 'clean-containment', NULL, 1, 6),
		(8, 'onward', 'clean-containment', NULL, 3, 8),
		(7, 'lookup', 'official-lookup', 'membership', 1, 7);
	INSERT INTO crosswalk_edge VALUES
		(2, 10, 20, NULL, NULL), (2, 11, 21, NULL, NULL),
		(3, 10, 30, NULL, NULL), (3, 11, 30, NULL, NULL), (3, 11, 31, NULL, NULL),
		(4, 10, 40, NULL, NULL), (4, 11, 41, NULL, NULL),
		(5, 10, 50, NULL, NULL), (5, 11, 51, NULL, NULL),
		(6, 10, 60, NULL, NULL), (7, 10, 70, NULL, NULL),
		(8, 31, 80, NULL, NULL);
	INSERT INTO crosswalk_weight VALUES
		(2, 10, 20, 'population', 1, NULL), (2, 11, 21, 'population', 1, NULL),
		(3, 10, 30, 'population', 1, NULL), (3, 11, 30, 'population', 0.4, NULL),
		(3, 11, 31, 'population', 0.6, NULL),
		(4, 10, 40, 'population', 1, NULL), (4, 11, 41, 'population', 1, NULL),
		(5, 10, 50, 'population', 1, NULL);
	INSERT INTO crosswalk_source VALUES
		(2, 10, 1), (2, 11, 0.9997), (3, 10, 1), (3, 11, 1),
		(4, 10, 1), (4, 11, 0.9), (5, 10, 1);
`);
const router = createRouter(database);
const splits = (crosswalk: number) => router.splits(router.hop([crosswalk]));

test("an overlap that carries every area whole splits nothing", () => {
	assert.equal(router.hop([2]).exact, false);
	assert.equal(splits(2), false);
});

test("an overlap that splits, prunes or cannot carry one area splits", () => {
	assert.equal(splits(3), true);
	assert.equal(splits(4), true);
	assert.equal(splits(5), true);
});

test("a containment never splits and a best-fit membership lookup always does", () => {
	assert.equal(splits(6), false);
	assert.equal(splits(7), true);
});

test("a route fills the areas its first release can reach", () => {
	const fills = (...crosswalks: number[]) =>
		router.fills(crosswalks.map((crosswalk) => router.hop([crosswalk])));
	assert.equal(fills(3), 2);
	// Area 11 is not contained, so only one of the two areas is filled.
	assert.equal(fills(6), 1);
});

test("a route fills only what every hop carries on", () => {
	const onward = router.hop([8]);
	assert.equal(router.fills([router.hop([3]), onward]), 1);
	// The same count when the route is asked about after another release's.
	assert.equal(router.fills([onward]), 1);
	assert.equal(router.fills([router.hop([3]), onward]), 1);
});
