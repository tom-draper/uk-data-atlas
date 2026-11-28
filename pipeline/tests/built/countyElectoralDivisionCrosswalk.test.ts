import assert from "node:assert/strict";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { afterAll, test } from "vitest";

/**
 * The derived crosswalks between county electoral divisions in the built
 * `atlas.sqlite`: May 2017 to May 2023, and May 2023 to May 2025. ONS publishes
 * no lookup between them, so they are calibrated against the published codes:
 * a division whose code is in both releases was not redrawn, so nearly all of
 * its residents stay in it. The 2017 divisions have no boundaries; postcodes
 * are placed in them by the February 2018 ONS Postcode Directory.
 */
const ATLAS = join(
	resolve(dirname(fileURLToPath(import.meta.url)), "../../.."),
	"data/build/atlas.sqlite",
);
const database = new DatabaseSync(ATLAS, { readOnly: true });
afterAll(() => database.close());

const rowsOf = (slug: string) =>
	database
		.prepare(
			`SELECT fa.code AS source, ta.code AS target, w.weight
			 FROM crosswalk_weight w
			 JOIN crosswalk c ON c.id = w.crosswalk_id
			 JOIN area_version f ON f.id = w.from_version_id JOIN area fa ON fa.id = f.area_id
			 JOIN area_version t ON t.id = w.to_version_id JOIN area ta ON ta.id = t.area_id
			 WHERE c.slug = ? AND w.basis_id = 'population'`,
		)
		.all(slug) as Array<{ source: string; target: string; weight: number }>;

const codes = (release: string) =>
	new Set(
		(
			database
				.prepare(
					`SELECT a.code FROM area_version v
					 JOIN area a ON a.id = v.area_id
					 JOIN area_release r ON r.id = v.release_id
					 WHERE r.geography = 'countyElectoralDivision' AND r.release = ?`,
				)
				.all(release) as Array<{ code: string }>
		).map((row) => row.code),
	);

for (const { from, to, weighed, continuing, misplaced } of [
	// Postcodes newer than February 2018 are in no 2017 division, and the 2017
	// placement is by the directory's grid references, the 2023 one by
	// generalised boundaries, so a few more residents move. The 352 divisions
	// of the six counties that became unitary authorities by May 2023 have no
	// target (see config/validation-waivers.json), so 1,367 are weighed.
	{
		from: "2017-05-en-names",
		to: "2023-05-en-bgc",
		weighed: 1350,
		continuing: 1200,
		misplaced: 0.02,
	},
	{
		from: "2023-05-en-bgc",
		to: "2025-05-en-bgc",
		weighed: 1350,
		continuing: 1000,
		misplaced: 0.01,
	},
]) {
	const rows = rowsOf(
		`county-electoral-division-${from}-to-${to}-postcode-overlap`,
	);

	test(`the ${from} to ${to} county electoral division crosswalk weighs every division in full`, () => {
		const totals = new Map<string, number>();
		for (const row of rows)
			totals.set(row.source, (totals.get(row.source) ?? 0) + row.weight);
		// A few divisions may hold no residents' postcodes and have no weight.
		assert.ok(totals.size > weighed, `${totals.size} divisions weighed`);
		for (const [code, total] of totals)
			assert.ok(Math.abs(total - 1) < 1e-6, `${code} sums to ${total}`);
	});

	test(`a county electoral division with the same code in ${from} and ${to} keeps its residents`, () => {
		const later = codes(to);
		const kept = new Map<string, number>();
		for (const row of rows)
			if (row.source === row.target)
				kept.set(row.source, (kept.get(row.source) ?? 0) + row.weight);
		const same = [...codes(from)].filter((code) => later.has(code));
		assert.ok(same.length > continuing, `${same.length} codes continue`);
		// Generalised boundaries and postcode centroids misplace a few residents.
		const low = same.filter((code) => (kept.get(code) ?? 0) < 0.95);
		assert.ok(
			low.length <= same.length * misplaced,
			`${low.length} of ${same.length} divisions keep under 95%: ${low.slice(0, 10).join(", ")}`,
		);
	});
}
