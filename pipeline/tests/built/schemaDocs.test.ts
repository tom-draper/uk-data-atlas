import assert from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterAll, test } from "vitest";

/**
 * `atlas.sqlite` describes itself (`pnpm data:build --only assemble-atlas`):
 * every table and view has a row in `schema_table`, and every worked example
 * runs and returns rows.
 */
const ATLAS = join(
	resolve(dirname(fileURLToPath(import.meta.url)), "../../.."),
	"data/build/atlas.sqlite",
);
const database = new DatabaseSync(ATLAS, { readOnly: true });
afterAll(() => database.close());

const all = (sql: string) => database.prepare(sql).all();

test("all ordinary published tables are strict", () => {
	// FTS virtual and shadow tables are managed by SQLite and cannot be STRICT.
	assert.deepEqual(
		all(`SELECT name FROM pragma_table_list
			 WHERE schema = 'main' AND type = 'table'
			   AND name NOT GLOB 'sqlite_*' AND strict = 0`),
		[],
	);
});

test("every worked example returns rows", () => {
	const examples = all(
		"SELECT id, sql FROM schema_example ORDER BY position",
	) as Array<{ id: string; sql: string }>;
	assert.ok(examples.length > 0);
	for (const { id, sql } of examples)
		assert.ok(all(sql).length > 0, `example ${id} returned no rows`);
});

test("every area in v_area_current has a name", () => {
	assert.deepEqual(
		all(
			"SELECT geography, count(*) AS areas FROM v_area_current WHERE trim(name) = '' GROUP BY geography",
		),
		[],
	);
});

test("schema_table covers every table and view", () => {
	const missing = all(
		`SELECT l.name FROM pragma_table_list l
		 WHERE l.schema = 'main' AND l.name NOT GLOB 'sqlite_*' AND l.type IN ('table', 'view', 'virtual')
		   AND l.name NOT IN (SELECT name FROM schema_table)`,
	);
	assert.deepEqual(missing, []);
	const unknown = all(
		`SELECT name FROM schema_table
		 WHERE name NOT IN (SELECT name FROM pragma_table_list WHERE schema = 'main')`,
	);
	assert.deepEqual(unknown, []);
	assert.deepEqual(
		all(
			"SELECT name FROM schema_table WHERE trim(description) = '' OR audience NOT IN ('core', 'reference', 'internal')",
		),
		[],
	);
});

test("schema_column covers every declared column", () => {
	const missing = all(
		`SELECT t.name AS table_name, c.name AS column_name
		 FROM schema_table t JOIN pragma_table_xinfo(t.name) c
		 WHERE c.hidden <> 1
		   AND NOT EXISTS (SELECT 1 FROM schema_column d WHERE d.table_name = t.name AND d.column_name = c.name)`,
	);
	assert.deepEqual(missing, []);
});

test("the guide and the search table answer", () => {
	assert.ok(
		all("SELECT body FROM schema_guide ORDER BY position").length > 0,
	);
	for (const kind of [
		"measure",
		"dataset",
		"dimension_member",
		"area",
		"place",
	])
		assert.ok(
			all(`SELECT 1 FROM search WHERE kind = '${kind}' LIMIT 1`).length >
				0,
			`search holds no ${kind}`,
		);
	assert.ok(
		all(
			"SELECT key FROM search WHERE search MATCH 'manchester' AND kind = 'area'",
		).length > 0,
	);
});

test("v_area_current is each area once, at its latest inventory version", () => {
	assert.deepEqual(
		all(
			"SELECT (SELECT count(*) FROM area) AS areas, (SELECT count(*) FROM v_area_current) AS current_rows, (SELECT count(DISTINCT area_id) FROM v_area_current) AS distinct_areas",
		).map((row) => [row.areas, row.current_rows, row.distinct_areas]),
		all("SELECT count(*) AS n FROM area").map((row) => [
			row.n,
			row.n,
			row.n,
		]),
	);
	// Published releases first, then versions in the inventory, then the newest.
	assert.deepEqual(
		all(
			`SELECT a.code FROM area a JOIN v_area_current c ON c.area_id = a.id
			 WHERE c.name IS NOT (SELECT v.name FROM area_version v JOIN area_release r ON r.id = v.release_id
			                      WHERE v.area_id = a.id ORDER BY r.planned, v.in_inventory DESC, r.release DESC LIMIT 1)`,
		),
		[],
	);
});

test("every area and place is searchable, and v_series lists every series", () => {
	assert.deepEqual(
		all(
			"SELECT (SELECT count(*) FROM search WHERE kind = 'area') AS areas, (SELECT count(*) FROM search WHERE kind = 'place') AS places",
		),
		all(
			"SELECT (SELECT count(*) FROM area) AS areas, (SELECT count(*) FROM place) AS places",
		),
	);
	assert.deepEqual(
		all("SELECT count(*) AS n FROM v_series"),
		all("SELECT count(*) AS n FROM series"),
	);
});

test("measure semantics describe units, universes and dimension-selected pay", () => {
	assert.deepEqual(
		all(`SELECT m.statistic, u.kind, u.scale, p.slug AS universe
			FROM measure m JOIN unit u ON u.id = m.unit_id
			JOIN universe p ON p.id = m.universe_id
			WHERE m.slug = 'fuel-poverty-rate'`).map((row) => [
			row.statistic,
			row.kind,
			row.scale,
			row.universe,
		]),
		[["rate", "percent", 100, "households"]],
	);
	assert.deepEqual(
		all(`SELECT m.statistic, d.slug AS dimension FROM measure m
			JOIN dimension d ON d.id = m.statistic_dimension_id
			WHERE m.slug = 'gross-annual-pay'`).map((row) => [
			row.statistic,
			row.dimension,
		]),
		[["by-dimension", "pay-statistic"]],
	);
	assert.deepEqual(
		all(
			`SELECT m.slug FROM measure m JOIN universe p ON p.id = m.universe_id
				WHERE p.slug = 'unknown'`,
		),
		[],
	);
	assert.deepEqual(
		all(
			`SELECT m.slug, p.slug AS universe FROM measure m
				JOIN universe p ON p.id = m.universe_id
				WHERE m.slug IN ('band-d-council-tax', 'house-price-to-earnings-ratio')
				ORDER BY m.slug`,
		).map((row) => [row.slug, row.universe]),
		[
			["band-d-council-tax", "band-d-equivalent-dwellings"],
			["house-price-to-earnings-ratio", "not-applicable"],
		],
	);
	assert.deepEqual(
		all(`SELECT m.slug FROM measure m JOIN measure_conversion c ON c.measure_id = m.id
			WHERE c.rule = 'sum' AND m.statistic NOT IN ('count', 'total')`),
		[],
	);
});

test("published weighted means without weights are only carried", () => {
	assert.deepEqual(
		all(`SELECT m.slug FROM measure m JOIN measure_conversion c ON c.measure_id = m.id
			WHERE m.aggregation = 'weighted_mean' AND m.weight_id IS NULL AND c.rule <> 'carry'`),
		[],
	);
	assert.equal(
		all(
			"SELECT id FROM measure WHERE aggregation = 'weighted_mean' AND weight_id IS NULL",
		).length,
		5,
	);
});
