import assert from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterAll, test } from "vitest";
import { STANDARD_WARD_RELEASE } from "../../src/conversion/standardPlan.ts";

/**
 * The ward populations scaled to the published 2022 count in the built
 * `atlas.sqlite` (`pnpm data:build --only assemble-atlas`).
 */
const ATLAS = join(
	resolve(dirname(fileURLToPath(import.meta.url)), "../../.."),
	"data/build/atlas.sqlite",
);
const database = new DatabaseSync(ATLAS, { readOnly: true });
afterAll(() => database.close());

const one = (sql: string, ...params: string[]) =>
	database.prepare(sql).get(...params) as Record<string, number>;

const SCALED =
	"SELECT series_id FROM series_model WHERE model_id = 'ward-scaled'";

test("scaled ward populations are estimates of every year but 2022", () => {
	assert.deepEqual(
		{
			...one(`SELECT count(DISTINCT p.label) AS years,
				sum(p.label = '2022') AS anchor, sum(o.status_id <> 2) AS exact,
				sum(o.lower IS NULL OR o.upper IS NULL OR o.lower > o.value OR o.upper < o.value) AS unbounded
			FROM observation o JOIN period p ON p.id = o.period_id
			WHERE o.series_id IN (${SCALED})`),
		},
		{ years: 14, anchor: 0, exact: 0, unbounded: 0 },
	);
});

test("no year of the default view jumps from the one before", () => {
	// Paired here, as joining the view to itself takes SQLite many minutes.
	const held = new Map<string, { value: number; dataset: string }>();
	const rows = database
		.prepare(
			`SELECT area_code AS ward, CAST(period AS INTEGER) AS year, value, dataset
			FROM v_observation_default
			WHERE measure = 'population' AND geography = 'ward' AND release = ?`,
		)
		.all(STANDARD_WARD_RELEASE.replace("ward:", "")) as {
		ward: string;
		year: number;
		value: number;
		dataset: string;
	}[];
	for (const row of rows) held.set(`${row.ward} ${row.year}`, row);

	for (let year = 2012; year <= 2025; year++) {
		let pairs = 0;
		let jumps = 0;
		let estimates = 0;
		for (const { ward, value, dataset } of rows.filter(
			(row) => row.year === year,
		)) {
			const before = held.get(`${ward} ${year - 1}`);
			if (!before) continue;
			pairs++;
			if (Math.abs(value - before.value) > 0.2 * before.value) jumps++;
			if (dataset === "population" || before.dataset === "population")
				estimates++;
		}
		assert.ok(pairs > 6_000, `${year}: only ${pairs} wards to compare`);
		if (year === 2022 || year === 2023)
			assert.ok(estimates > 6_000, `${estimates} pairs touch 2022`);
		assert.ok(
			jumps / pairs < 0.005,
			`${year}: ${jumps} of ${pairs} jump over 20%`,
		);
	}
});
