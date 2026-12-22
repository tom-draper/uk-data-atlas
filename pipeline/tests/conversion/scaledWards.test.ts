import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "vitest";
import {
	scaledBound,
	writeScaledWards,
} from "../../src/conversion/scaledWards.ts";

const LSOA = "population-lsoa/population/lsoa:2021/sex=all";

/**
 * Four small areas, and two ward releases. Release 2 is a hop on from release
 * 1: small areas 1 and 2 make ward 11, 3 makes ward 12, 4 makes ward 13, and
 * the route back turns them into wards 21, 22 and 23. Ward estimates are
 * published on release 1 by single year of age.
 */
const ATLAS = `
CREATE TABLE dataset (id INTEGER PRIMARY KEY, slug TEXT NOT NULL);
CREATE TABLE measure (id INTEGER PRIMARY KEY, slug TEXT NOT NULL);
CREATE TABLE dimension (id INTEGER PRIMARY KEY, slug TEXT NOT NULL);
CREATE TABLE dimension_member (id INTEGER PRIMARY KEY, code TEXT NOT NULL);
CREATE TABLE area_release (id INTEGER PRIMARY KEY, geography TEXT NOT NULL, release TEXT NOT NULL);
CREATE TABLE period (id INTEGER PRIMARY KEY, label TEXT NOT NULL, kind TEXT NOT NULL);
CREATE TABLE series (
	id INTEGER PRIMARY KEY, dataset_id INTEGER NOT NULL, measure_id INTEGER NOT NULL,
	release_id INTEGER NOT NULL, method TEXT NOT NULL,
	derived_from_id INTEGER REFERENCES series(id), key TEXT NOT NULL UNIQUE);
CREATE TABLE series_member (series_id INTEGER, dimension_id INTEGER, member_id INTEGER);
CREATE TABLE series_crosswalk (series_id INTEGER, position INTEGER, crosswalk_id INTEGER, reversed INTEGER);
CREATE TABLE series_conversion (series_id INTEGER PRIMARY KEY, basis_id TEXT NOT NULL);
CREATE TABLE crosswalk (
	id INTEGER PRIMARY KEY, slug TEXT NOT NULL, method TEXT NOT NULL, purpose TEXT,
	from_release_id INTEGER NOT NULL, to_release_id INTEGER NOT NULL);
CREATE TABLE crosswalk_edge (
	crosswalk_id INTEGER, from_version_id INTEGER, to_version_id INTEGER, relation INTEGER, change INTEGER);
CREATE TABLE crosswalk_source (crosswalk_id INTEGER, from_version_id INTEGER, coverage REAL);
CREATE TABLE crosswalk_weight (
	crosswalk_id INTEGER, from_version_id INTEGER, to_version_id INTEGER, basis_id TEXT, weight REAL, source_share REAL);
CREATE TABLE observation (
	series_id INTEGER NOT NULL, area_version_id INTEGER NOT NULL, period_id INTEGER NOT NULL,
	value REAL, status_id INTEGER NOT NULL, lower REAL, upper REAL, category_id INTEGER);
INSERT INTO dataset VALUES (1, 'population-lsoa'), (2, 'population');
INSERT INTO measure VALUES (1, 'population');
INSERT INTO dimension VALUES (1, 'sex'), (2, 'age');
INSERT INTO dimension_member VALUES (1, 'all'), (2, '0'), (3, '1');
INSERT INTO area_release VALUES (1, 'lsoa', '2021'), (2, 'ward', 'one'), (3, 'ward', 'two');
INSERT INTO period VALUES (21, '2021', 'year'), (22, '2022', 'year'), (24, '2024', 'year');
INSERT INTO series VALUES
	(1, 1, 1, 1, 'published', NULL, '${LSOA}'),
	(2, 1, 1, 2, 'converted', 1, '${LSOA}~converted:ward:one'),
	(3, 1, 1, 3, 'converted', 1, '${LSOA}~converted:ward:two'),
	(4, 2, 1, 2, 'published', NULL, 'population/age=0'),
	(5, 2, 1, 2, 'published', NULL, 'population/age=1'),
	(6, 2, 1, 3, 'converted', 4, 'population/sex=all~converted:ward:two');
INSERT INTO series_member VALUES
	(1, 1, 1), (2, 1, 1), (3, 1, 1), (4, 1, 1), (4, 2, 2), (5, 1, 1), (5, 2, 3), (6, 1, 1);
INSERT INTO series_crosswalk VALUES (2, 0, 1, 0), (3, 0, 1, 0), (3, 1, 2, 1);
INSERT INTO series_conversion VALUES (2, 'population'), (3, 'population'), (6, 'population');
INSERT INTO crosswalk VALUES
	(1, 'lookup', 'official-lookup', 'membership', 1, 2),
	(2, 'continuity', 'extent-continuity', 'identity', 3, 2);
INSERT INTO crosswalk_edge (crosswalk_id, from_version_id, to_version_id) VALUES
	(1, 1, 11), (1, 2, 11), (1, 3, 12), (1, 4, 13), (2, 21, 11), (2, 22, 12), (2, 23, 13);
INSERT INTO observation (series_id, area_version_id, period_id, value, status_id) VALUES
	(1, 1, 21, 90, 1), (1, 1, 22, 100, 1), (1, 1, 24, 110, 1),
	(1, 2, 21, 90, 1), (1, 2, 22, 100, 1), (1, 2, 24, 130, 1),
	(1, 3, 21, 50, 1), (1, 3, 22, 50, 1), (1, 3, 24, 50, 1),
	(1, 4, 21, 70, 1), (1, 4, 22, 70, 1), (1, 4, 24, 70, 1),
	(2, 11, 21, 180, 6), (2, 11, 24, 240, 6),
	(2, 12, 21, 50, 6), (2, 12, 24, 50, 6),
	(3, 21, 21, 180, 6), (3, 21, 24, 240, 6),
	(3, 22, 21, 50, 6), (3, 22, 22, 50, 6), (3, 22, 24, 50, 6),
	(3, 23, 21, 70, 6), (3, 23, 22, 70, 6), (3, 23, 24, 70, 6),
	(4, 11, 22, 60, 1), (5, 11, 22, 40, 1),
	(4, 12, 22, 30, 1), (5, 12, 22, 30, 1),
	(6, 21, 22, 100, 6);
INSERT INTO observation VALUES (6, 22, 22, 60, 2, 50, 70, NULL);
`;

const atlas = (extra = "") => {
	const database = new DatabaseSync(":memory:");
	database.exec(ATLAS + extra);
	return database;
};

const run = (database: DatabaseSync) => {
	let next = 900;
	return writeScaledWards(database, {
		series: { assign: () => next++ },
	} as never);
};

const rows = (database: DatabaseSync, sql: string) =>
	database
		.prepare(sql)
		.all()
		.map((row) => Object.values(row));

test("the other years take the level of the published 2022 count", () => {
	const database = atlas();
	assert.deepEqual(run(database), { series: 2, values: 6 });
	assert.deepEqual(
		rows(
			database,
			"SELECT s.key, s.method, s.derived_from_id, o.area_version_id, o.period_id, o.value FROM series s JOIN observation o ON o.series_id = s.id WHERE s.id >= 900 ORDER BY s.id, 4, 5",
		),
		[
			// 100 people over a small-area sum of 200, then 60 over 50.
			[`${LSOA}~ward-scaled:ward:one`, "modelled", 1, 11, 21, 90],
			[`${LSOA}~ward-scaled:ward:one`, "modelled", 1, 11, 24, 120],
			[`${LSOA}~ward-scaled:ward:one`, "modelled", 1, 12, 21, 60],
			[`${LSOA}~ward-scaled:ward:one`, "modelled", 1, 12, 24, 60],
			// Ward 22's 2022 count is a split and ward 23 has none.
			[`${LSOA}~ward-scaled:ward:two`, "modelled", 1, 21, 21, 90],
			[`${LSOA}~ward-scaled:ward:two`, "modelled", 1, 21, 24, 120],
		],
	);
});

test("every value is an estimate, with bounds that widen away from 2022", () => {
	const database = atlas();
	run(database);
	assert.deepEqual(
		rows(
			database,
			"SELECT DISTINCT period_id, status_id, lower, upper FROM observation WHERE series_id = 900 AND area_version_id = 11 ORDER BY 1",
		),
		[
			[21, 2, 85, 95],
			[24, 2, 113, 127],
		],
	);
	assert.deepEqual([2023, 2021, 2024, 2011].map(scaledBound), [
		0.05,
		0.05,
		0.055,
		0.05 + 0.005 * 10,
	]);
});

test("a scaled series keeps the members and route of the one it scales", () => {
	const database = atlas();
	run(database);
	assert.deepEqual(
		rows(database, "SELECT * FROM series_member WHERE series_id = 901"),
		[[901, 1, 1]],
	);
	assert.deepEqual(
		rows(
			database,
			"SELECT * FROM series_crosswalk WHERE series_id = 901 ORDER BY position",
		),
		[
			[901, 0, 1, 0],
			[901, 1, 2, 1],
		],
	);
	assert.deepEqual(rows(database, "SELECT id, licence_id FROM model"), [
		["ward-scaled", null],
	]);
	assert.deepEqual(rows(database, "SELECT role, key FROM model_input"), [
		["small-area population", LSOA],
		["ward population", "dataset:population (mid-2022 ward estimates)"],
	]);
	assert.deepEqual(rows(database, "SELECT * FROM series_model"), [
		[900, "ward-scaled"],
		[901, "ward-scaled"],
	]);
});

test("the deprivation population takes the same factor, on the same small areas only", () => {
	const imd = (release: number) => `
		INSERT INTO dataset VALUES (3, 'imd');
		INSERT INTO period VALUES (25, '2025', 'year');
		INSERT INTO series VALUES
			(7, 3, 1, ${release}, 'published', NULL, 'imd/population'),
			(8, 3, 1, 2, 'converted', 7, 'imd/population~converted:ward:one');
		INSERT INTO series_conversion VALUES (8, 'population');
		INSERT INTO series_crosswalk VALUES (8, 0, 1, 0);
		INSERT INTO observation (series_id, area_version_id, period_id, value, status_id) VALUES
			(7, 1, 25, 102, 1), (7, 2, 25, 104, 1), (8, 11, 25, 206, 6);`;
	const database = atlas(imd(1));
	assert.deepEqual(run(database), { series: 3, values: 7 });
	assert.deepEqual(
		rows(
			database,
			"SELECT s.key, s.dataset_id, o.area_version_id, o.period_id, o.value FROM series s JOIN observation o ON o.series_id = s.id WHERE s.id = 902",
		),
		[["imd/population~ward-scaled:ward:one", 3, 11, 25, 103]],
	);
	assert.deepEqual(run(atlas(imd(9))), { series: 2, values: 6 });
});

test("crosswalks between the same two releases are one step", () => {
	// Release two again, forwards: continuity carries wards 11 and 13, and the
	// publisher's history, which also lists ward 11, carries ward 12.
	const database = atlas(`
		INSERT INTO crosswalk VALUES
			(3, 'continuity-on', 'extent-continuity', 'identity', 2, 3),
			(4, 'history', 'official-lookup', NULL, 2, 3);
		INSERT INTO crosswalk_edge (crosswalk_id, from_version_id, to_version_id) VALUES
			(3, 11, 21), (3, 13, 23), (4, 11, 23), (4, 12, 22);
		DELETE FROM series_crosswalk WHERE series_id = 3;
		INSERT INTO series_crosswalk VALUES (3, 0, 1, 0), (3, 1, 3, 0), (3, 2, 4, 0);
		UPDATE observation SET status_id = 6 WHERE series_id = 6;
	`);
	run(database);
	assert.deepEqual(
		rows(
			database,
			"SELECT area_version_id, period_id, value FROM observation WHERE series_id = 901 ORDER BY 1, 2",
		),
		[
			[21, 21, 90],
			[21, 24, 120],
			[22, 21, 60],
			[22, 24, 60],
		],
	);
});

test("fails when a route no longer gives the converted sum", () => {
	assert.throws(
		() =>
			run(
				atlas(
					"DELETE FROM crosswalk_edge WHERE crosswalk_id = 1 AND from_version_id = 2;",
				),
			),
		/area version 11 holds 180 but its small areas add up to 90/,
	);
});

test("an atlas with no ward estimates gets no scaled series", () => {
	const database = atlas("DELETE FROM observation WHERE series_id >= 4;");
	assert.deepEqual(run(database), { series: 0, values: 0 });
	assert.deepEqual(
		rows(database, "SELECT name FROM sqlite_schema WHERE name = 'model'"),
		[],
	);
});
