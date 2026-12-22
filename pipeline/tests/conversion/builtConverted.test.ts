import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import {
	POPULATION_DATASETS,
	POPULATION_GEOGRAPHIES,
	STANDARD_RELEASES,
	STANDARD_TOTAL_DATASETS,
	STANDARD_WARD_RELEASE,
	WARD_POPULATION_DATASET,
} from "../../src/conversion/standardPlan";
import { nationOf, releaseNationsOf } from "../../src/storage/seriesCoverage";

/**
 * The converted series in the built atlas, checked against the contract the
 * documentation gives them. Skipped where no atlas has been built, and where
 * the one built predates the standard releases.
 */

const path = fileURLToPath(
	new URL("../../../data/build/atlas.sqlite", import.meta.url),
);

const open = () => {
	if (!existsSync(path)) return undefined;
	const database = new DatabaseSync(path, { readOnly: true });
	const columns = database
		.prepare("SELECT name FROM pragma_table_info('conversion_skip')")
		.all();
	if (columns.length === 0) {
		database.close();
		return undefined;
	}
	return database;
};

const count = (database: DatabaseSync, sql: string) =>
	(database.prepare(sql).get() as { n: number }).n;

test("every converted series names its rule, crosswalks, basis and scores", (context) => {
	const database = open();
	if (!database) return context.skip();
	context.onTestFinished(() => database.close());

	assert.ok(
		count(
			database,
			"SELECT count(*) n FROM series WHERE method = 'converted'",
		) > 0,
	);
	assert.equal(
		count(
			database,
			`SELECT count(*) n FROM series s
			WHERE s.method = 'converted'
				AND NOT EXISTS (SELECT 1 FROM series_conversion c WHERE c.series_id = s.id)`,
		),
		0,
		"a converted series has no series_conversion row",
	);
	assert.equal(
		count(
			database,
			`SELECT count(*) n FROM series_conversion
			WHERE exact_share NOT BETWEEN 0 AND 1 OR coverage NOT BETWEEN 0 AND 1
				OR basis_id NOT IN (SELECT id FROM weight_basis)`,
		),
		0,
	);
	assert.equal(
		count(
			database,
			`SELECT count(*) n FROM series s
			WHERE s.method = 'converted'
				AND NOT EXISTS (SELECT 1 FROM series_crosswalk x WHERE x.series_id = s.id)
				AND NOT EXISTS (SELECT 1 FROM series_input i WHERE i.series_id = s.id)`,
		),
		0,
		"a converted series names no crosswalk and no input",
	);
});

test("converted values are derived or estimated and published series are untouched", (context) => {
	const database = open();
	if (!database) return context.skip();
	context.onTestFinished(() => database.close());

	assert.equal(
		count(
			database,
			`SELECT count(*) n FROM observation o
			JOIN series s ON s.id = o.series_id
			WHERE s.method = 'converted' AND o.status_id NOT IN (2, 6)`,
		),
		0,
		"a converted value claims to be observed",
	);
	assert.equal(
		count(
			database,
			`SELECT count(*) n FROM series_conversion c
			JOIN series s ON s.id = c.series_id
			WHERE s.method <> 'converted'`,
		),
		0,
		"a published series has a conversion row",
	);
});

test("a series that is wholly exact is scored 1 and one with a split is not", (context) => {
	const database = open();
	if (!database) return context.skip();
	context.onTestFinished(() => database.close());

	assert.equal(
		count(
			database,
			"SELECT count(*) n FROM series_conversion WHERE exact = 1 AND exact_share < 1",
		),
		0,
		"a series marked exact carries an estimated share",
	);
});

test("conversion skips have valid reasons and published skips have a publisher on the target", (context) => {
	const database = open();
	if (!database) return context.skip();
	context.onTestFinished(() => database.close());

	assert.equal(
		count(
			database,
			`SELECT count(*) n FROM conversion_skip
			WHERE reason NOT IN ('refused-measure','no-route','published-on-target','missing-component','no-values','better-route','residual')
				OR series < 1`,
		),
		0,
	);
	const placeholders = (values: readonly string[]) =>
		values.map(() => "?").join(", ");
	// An all-ages population total can be skipped if any dataset publishes
	// the measure on the target. Other series need the same dataset there.
	const unsupported = database
		.prepare(
			`SELECT d.slug AS dataset, m.slug AS measure,
				t.geography || ':' || t.release AS target
			FROM conversion_skip k
			JOIN dataset d ON d.id = k.dataset_id
			JOIN measure m ON m.id = k.measure_id
			JOIN area_release t ON t.id = k.target_release_id
			WHERE k.reason = 'published-on-target'
				AND NOT EXISTS (
					SELECT 1 FROM series s
					WHERE s.method = 'published'
						AND s.measure_id = k.measure_id AND s.release_id = k.target_release_id
						AND (s.dataset_id = k.dataset_id OR (
							m.slug = 'population' AND d.slug IN (${placeholders(POPULATION_DATASETS)})
							AND t.geography IN (${placeholders(POPULATION_GEOGRAPHIES)})
							AND k.source_release_id <> k.target_release_id
							AND (t.geography || ':' || t.release NOT IN (${placeholders(STANDARD_RELEASES)})
								OR d.slug IN (${placeholders(STANDARD_TOTAL_DATASETS)})
								OR (d.slug = ? AND t.geography || ':' || t.release = ?)))))`,
		)
		.all(
			...POPULATION_DATASETS,
			...POPULATION_GEOGRAPHIES,
			...STANDARD_RELEASES,
			...STANDARD_TOTAL_DATASETS,
			WARD_POPULATION_DATASET,
			STANDARD_WARD_RELEASE,
		);
	assert.deepEqual(unsupported, []);
});

test("a summed series that scores full coverage keeps the total of its source", (context) => {
	const database = open();
	if (!database) return context.skip();
	context.onTestFinished(() => database.close());

	const rows = database
		.prepare(
			`SELECT s.id, s.key, s.derived_from_id AS sourceId,
				s.release_id AS toRelease, k.release_id AS fromRelease,
				(SELECT sum(value) FROM observation WHERE series_id = s.id) AS converted,
				(SELECT sum(value) FROM observation WHERE series_id = s.derived_from_id) AS source,
				k.key AS sourceKey
			FROM series s JOIN series_conversion c ON c.series_id = s.id
			JOIN series k ON k.id = s.derived_from_id
			JOIN area_release r ON r.id = s.release_id
			WHERE s.method = 'converted' AND c.rule = 'sum' AND c.coverage = 1
				-- A planned release holds only the areas its order creates, so it
				-- covers them fully yet keeps only their share of the total.
				AND r.planned = 0`,
		)
		.all() as {
		key: string;
		sourceId: number;
		toRelease: number;
		fromRelease: number;
		converted: number;
		source: number;
		sourceKey: string;
	}[];
	// A source area in a nation the target release does not cover, as a
	// Scottish council is for England and Wales, is left out, not dropped.
	const nations = releaseNationsOf(database);
	const sourceValues = database.prepare(
		`SELECT a.code, o.value FROM observation o
		JOIN area_version v ON v.id = o.area_version_id
		JOIN area a ON a.id = v.area_id
		WHERE o.series_id = ?`,
	);
	for (const row of rows) {
		const covered = nations.get(row.toRelease) ?? [];
		const from = nations.get(row.fromRelease) ?? [];
		if (covered.length === 0 || from.every((n) => covered.includes(n)))
			continue;
		row.source = 0;
		for (const { code, value } of sourceValues.iterate(
			row.sourceId,
		) as Iterable<{ code: string; value: number }>) {
			const nation = nationOf(code, from);
			if (nation === "?" || covered.includes(nation)) row.source += value;
		}
	}
	// A total of persons of all ages is summed from the single years of age, and
	// names one of them as its source. What it must keep is the sum of them all.
	const ages = database.prepare(
		`SELECT sum(o.value) AS total FROM observation o JOIN series k ON k.id = o.series_id
		WHERE k.method = 'published' AND k.key LIKE ? ESCAPE '\\'`,
	);
	for (const row of rows) {
		if (!/\/age=/.test(row.sourceKey) || /\/age=/.test(row.key)) continue;
		const like = row.sourceKey
			.replace(/[\\%_]/g, "\\$&")
			.replace(/\/age=[^/]*/, "/age=%");
		row.source = (ages.get(like) as { total: number }).total;
	}
	assert.ok(rows.length > 0);
	const lost = rows.filter(
		(row) =>
			Math.abs(row.converted - row.source) >
			1e-6 * Math.max(1, Math.abs(row.source)),
	);
	assert.deepEqual(
		lost.map((row) => row.key),
		[],
		"a series scores full coverage yet drops some of its source's total",
	);
});

/** The value of a series in the area with a code, or undefined. */
const valueAt = (database: DatabaseSync, key: string, code: string) =>
	(
		database
			.prepare(
				`SELECT o.value AS value FROM observation o
				JOIN series s ON s.id = o.series_id
				JOIN area_version av ON av.id = o.area_version_id
				JOIN area a ON a.id = av.area_id
				WHERE s.key = ? AND a.code = ?`,
			)
			.get(key, code) as { value: number } | undefined
	)?.value;

const CONVERTED_TO_LA = "~converted:localAuthority:2026-05-uk-bgc";

test("fuel poverty across the Cumbria merge is the sum of its parts over the sum of its households", (context) => {
	const database = open();
	if (!database) return context.skip();
	context.onTestFinished(() => database.close());

	const stem = "fuel-poverty/%s/lsoa:2021-12-ew-bgc-v5" + CONVERTED_TO_LA;
	const at = (measure: string, code: string) =>
		valueAt(database, stem.replace("%s", measure), code);
	const poor = at("fuel-poor-households", "E06000063");
	const households = at("households", "E06000063");
	const rate = at("fuel-poverty-rate", "E06000063");
	if (poor === undefined || households === undefined || rate === undefined)
		return context.skip();

	// Rebuilt from the converted numerator and denominator, a percentage.
	assert.ok(Math.abs(rate - (100 * poor) / households) < 1e-9);

	// Allerdale, Carlisle and Copeland sum to Cumberland, and the rate is not
	// the mean of the published small-area rates.
	const published = (measure: string) => {
		const id = (
			database
				.prepare("SELECT id FROM series WHERE key = ?")
				.get(`fuel-poverty/${measure}/lsoa:2021-12-ew-bgc-v5`) as {
				id: number;
			}
		).id;
		return database
			.prepare(
				`SELECT o.value AS value FROM observation o
				JOIN area_version av ON av.id = o.area_version_id
				WHERE o.series_id = ?
					AND (av.name LIKE 'Allerdale %' OR av.name LIKE 'Carlisle %' OR av.name LIKE 'Copeland %')`,
			)
			.all(id)
			.map((row) => (row as { value: number }).value);
	};
	const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
	const rates = published("fuel-poverty-rate");
	assert.equal(poor, sum(published("fuel-poor-households")));
	assert.equal(households, sum(published("households")));
	assert.ok(Math.abs(rate - sum(rates) / rates.length) > 1e-3);
});

test("a split population is estimated within bounds that hold the published figure", (context) => {
	const database = open();
	if (!database) return context.skip();
	context.onTestFinished(() => database.close());

	const key = `population-constituency/population/constituency:2024-07-uk-bgc${CONVERTED_TO_LA}`;
	const series = database
		.prepare(
			`SELECT s.id, c.exact, c.exact_share AS share FROM series s
			JOIN series_conversion c ON c.series_id = s.id WHERE s.key = ?`,
		)
		.get(key) as { id: number; exact: number; share: number } | undefined;
	if (!series) return context.skip();

	// A split makes the series inexact, and its split values carry bounds.
	assert.equal(series.exact, 0);
	assert.ok(series.share < 1);
	const estimated = database
		.prepare(
			`SELECT o.value, o.lower, o.upper, o.period_id AS period, a.code
			FROM observation o
			JOIN area_version av ON av.id = o.area_version_id
			JOIN area a ON a.id = av.area_id
			WHERE o.series_id = ? AND o.status_id = 2`,
		)
		.all(series.id) as {
		value: number;
		lower: number;
		upper: number;
		period: number;
		code: string;
	}[];
	assert.ok(estimated.length > 0);
	for (const row of estimated)
		assert.ok(row.lower <= row.value && row.value <= row.upper);

	// The authority estimates the population series publishes, summed over ages.
	const published = database
		.prepare(
			`SELECT a.code, o.period_id AS period, sum(o.value) AS value
			FROM series s
			JOIN observation o ON o.series_id = s.id
			JOIN area_version av ON av.id = o.area_version_id
			JOIN area a ON a.id = av.area_id
			WHERE s.key LIKE 'population-uk/population/%sex=all${CONVERTED_TO_LA}'
			GROUP BY a.code, o.period_id`,
		)
		.all() as { code: string; period: number; value: number }[];
	const truth = new Map(
		published.map((row) => [`${row.code}|${row.period}`, row.value]),
	);
	const compared = estimated.filter((row) =>
		truth.has(`${row.code}|${row.period}`),
	);
	assert.ok(compared.length > 0);
	const held = compared.filter((row) => {
		const value = truth.get(`${row.code}|${row.period}`)!;
		return row.lower <= value && value <= row.upper;
	});
	assert.ok(
		held.length / compared.length >= 0.99,
		`bounds held ${held.length} of ${compared.length} published figures`,
	);
});

test("turnout is rebuilt as a mean weighted by electorate, so it stays between its sources", (context) => {
	const database = open();
	if (!database) return context.skip();
	context.onTestFinished(() => database.close());

	const measure = database
		.prepare(
			`SELECT w.slug AS weight, mc.rule FROM measure m
			JOIN measure_conversion mc ON mc.measure_id = m.id
			LEFT JOIN measure w ON w.id = m.weight_id
			WHERE m.slug = 'turnout'`,
		)
		.get() as { weight: string | null; rule: string } | undefined;
	if (!measure) return context.skip();
	assert.equal(measure.weight, "electorate");
	assert.notEqual(measure.rule, "refuse");

	const converted = database
		.prepare(
			`SELECT s.id, s.derived_from_id AS source FROM series s
			JOIN measure m ON m.id = s.measure_id
			WHERE m.slug = 'turnout' AND s.method = 'converted'`,
		)
		.all() as { id: number; source: number }[];
	assert.ok(converted.length > 0);
	const range = database.prepare(
		`SELECT period_id AS period, min(value) AS low, max(value) AS high
		FROM observation WHERE series_id = ? GROUP BY period_id`,
	);
	const values = database.prepare(
		"SELECT period_id AS period, value FROM observation WHERE series_id = ?",
	);
	for (const series of converted) {
		const bounds = new Map(
			(
				range.all(series.source) as {
					period: number;
					low: number;
					high: number;
				}[]
			).map((row) => [row.period, row]),
		);
		for (const row of values.all(series.id) as {
			period: number;
			value: number;
		}[]) {
			const source = bounds.get(row.period);
			assert.ok(source, "a converted period the source does not hold");
			assert.ok(
				row.value >= source.low - 1e-9 &&
					row.value <= source.high + 1e-9,
				`a mean of turnouts falls outside them (${row.value})`,
			);
		}
	}
});

test("a ward unchanged since the ward estimates holds the published count, not small areas", (context) => {
	const database = open();
	if (!database) return context.skip();
	context.onTestFinished(() => database.close());

	// Wards that keep the code the estimates are published on, by release and
	// by the dataset their converted 2022 total comes from.
	const rows = database
		.prepare(
			`WITH published AS (
				SELECT v.area_id, sum(o.value) AS total
				FROM series s JOIN dataset d ON d.id = s.dataset_id
				JOIN measure m ON m.id = s.measure_id
				JOIN observation o ON o.series_id = s.id
				JOIN area_version v ON v.id = o.area_version_id
				WHERE d.slug = 'population' AND m.slug = 'population'
					AND s.method = 'published' AND s.key LIKE '%/age=%/sex=all'
				GROUP BY v.area_id
			)
			SELECT r.geography || ':' || r.release AS target, d.slug AS dataset,
				count(*) AS wards, sum(abs(o.value - published.total) >= 1) AS moved
			FROM series s JOIN dataset d ON d.id = s.dataset_id
			JOIN measure m ON m.id = s.measure_id
			JOIN area_release r ON r.id = s.release_id
			JOIN observation o ON o.series_id = s.id
			JOIN period p ON p.id = o.period_id
			JOIN area_version v ON v.id = o.area_version_id
			JOIN published ON published.area_id = v.area_id
			WHERE m.slug = 'population' AND s.method = 'converted'
				AND r.geography = 'ward' AND p.label = '2022'
				AND s.key NOT LIKE '%age=%'
				AND d.slug IN ('population', 'population-lsoa')
			GROUP BY target, d.slug`,
		)
		.all() as {
		target: string;
		dataset: string;
		wards: number;
		moved: number;
	}[];
	const official = new Map(
		rows
			.filter((row) => row.dataset === "population")
			.map((row) => [row.target, row]),
	);
	assert.ok((official.get(STANDARD_WARD_RELEASE)?.wards ?? 0) > 6_000);
	for (const { target, moved } of official.values())
		assert.equal(moved, 0, `${target} holds the published counts`);
	// A few wards kept their code through a boundary change. The standard
	// release holds the small areas beside the ward estimate.
	for (const { target, dataset, wards } of rows)
		if (dataset !== "population" && target !== STANDARD_WARD_RELEASE)
			assert.ok(wards <= 10, `${target}: ${wards} unchanged wards`);
});
