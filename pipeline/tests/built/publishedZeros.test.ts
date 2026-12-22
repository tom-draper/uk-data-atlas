import assert from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterAll, test } from "vitest";

const ATLAS = join(
	resolve(dirname(fileURLToPath(import.meta.url)), "../../.."),
	"data/build/atlas.sqlite",
);
const database = new DatabaseSync(ATLAS, { readOnly: true });
afterAll(() => database.close());

/** A rate or whole, and a count of the same dataset that is 0 when it is. */
const PAIRS = [
	["turnout", "party-votes"],
	["turnout", "valid-votes"],
	["electorate", "party-votes"],
	["electorate", "valid-votes"],
	["claimant-rate", "claimants"],
	["unemployment-rate", "unemployed-people"],
	["fuel-poverty-rate", "fuel-poor-households"],
	["children-in-relative-low-income-rate", "children-in-relative-low-income"],
	[
		"households-in-temporary-accommodation-rate",
		"households-in-temporary-accommodation",
	],
	["recorded-crimes-per-1000-residents", "recorded-crimes"],
	["public-ev-chargers-per-10000-residents", "public-ev-chargers"],
] as const;

/**
 * A 0 beside a count that is not 0 is a source cell left blank and read as a
 * number, so it should be missing instead.
 */
test("no published value is 0 where its count is not", () => {
	// CROSS JOIN fixes the join order: the few series first, then their values.
	const wrong = database.prepare(
		`SELECT d.slug AS dataset, count(DISTINCT o.area_version_id) AS areas
		FROM measure mr
		CROSS JOIN measure mc
		CROSS JOIN series s ON s.measure_id = mr.id AND s.method = 'published'
		CROSS JOIN dataset d ON d.id = s.dataset_id
		CROSS JOIN series t ON t.measure_id = mc.id
			AND t.dataset_id = s.dataset_id AND t.release_id = s.release_id
			AND t.method = 'published'
			AND NOT EXISTS (
				SELECT 1 FROM series_member a
				WHERE a.series_id = s.id AND NOT EXISTS (
					SELECT 1 FROM series_member b
					WHERE b.series_id = t.id AND b.member_id = a.member_id))
		CROSS JOIN observation o ON o.series_id = s.id AND o.value = 0
		CROSS JOIN observation c ON c.series_id = t.id
			AND c.area_version_id = o.area_version_id
			AND c.period_id = o.period_id AND c.value > 0
		WHERE mr.slug = ? AND mc.slug = ?
		GROUP BY d.slug`,
	);
	const measure = database.prepare("SELECT 1 FROM measure WHERE slug = ?");
	for (const [rate, count] of PAIRS) {
		for (const slug of [rate, count])
			assert.ok(measure.get(slug), `no measure ${slug}`);
		assert.deepEqual(wrong.all(rate, count), [], `${rate} and ${count}`);
	}
});
