import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, type TestContext } from "vitest";
import {
	COVERAGE_BASELINE,
	compareCoverage,
	formatCoverage,
	parseCoverage,
	readCoverage,
	writeCoverageBaseline,
} from "../../src/checks/coverageBaseline";
import { verifyCoverage } from "../../src/checks/verifyCoverage";

const SEATS_2017 = "constituency:2017-12-uk-bgc";
const SEATS_2019 = "constituency:2019-12-uk-bgc";
const COUNCILS = "localAuthority:2026-05-uk-bgc";
const group = (source: string) =>
	["general-election", "converted", source, COUNCILS].join("\t");

/**
 * A root with an atlas of one election dataset: votes and turnout for two sets
 * of seats, each converted to councils. `areas` is the councils with a value
 * for the 2019 votes and turnout.
 */
function fixture(context: TestContext, areas: [number, number]) {
	const root = mkdtempSync(join(tmpdir(), "atlas-coverage-check-"));
	context.onTestFinished(() =>
		rmSync(root, { recursive: true, force: true }),
	);
	mkdirSync(join(root, "data/build"), { recursive: true });
	mkdirSync(dirname(join(root, COVERAGE_BASELINE)), { recursive: true });
	const database = new DatabaseSync(join(root, "data/build/atlas.sqlite"));
	database.exec(`
		CREATE TABLE dataset (id INTEGER PRIMARY KEY, slug TEXT);
		CREATE TABLE area_release (id INTEGER PRIMARY KEY, geography TEXT, release TEXT);
		CREATE TABLE series (id INTEGER PRIMARY KEY, dataset_id INTEGER, release_id INTEGER, method TEXT, derived_from_id INTEGER);
		CREATE TABLE series_coverage (series_id INTEGER, period_id INTEGER, areas_with_value INTEGER);
		INSERT INTO dataset VALUES (1, 'general-election');
		INSERT INTO area_release VALUES (1, 'constituency', '2017-12-uk-bgc'),
			(2, 'constituency', '2019-12-uk-bgc'), (3, 'localAuthority', '2026-05-uk-bgc');
		INSERT INTO series VALUES (1, 1, 1, 'published', NULL), (2, 1, 2, 'published', NULL),
			(3, 1, 3, 'converted', 1), (4, 1, 3, 'converted', 2), (5, 1, 3, 'converted', 2);
		INSERT INTO series_coverage VALUES (1, 1, 650), (2, 2, 650), (3, 1, 24),
			(4, 2, ${areas[0]}), (5, 2, ${areas[1]});
	`);
	const coverage = readCoverage(database);
	database.close();
	return { root, coverage };
}

test("counts areas for each release the numbers came from", (context) => {
	const { coverage } = fixture(context, [77, 70]);
	assert.deepEqual(
		coverage,
		new Map([
			[group(SEATS_2017), { areas: 24, values: 24 }],
			[group(SEATS_2019), { areas: 77, values: 147 }],
			[
				`general-election\tpublished\t-\t${SEATS_2017}`,
				{ areas: 650, values: 650 },
			],
			[
				`general-election\tpublished\t-\t${SEATS_2019}`,
				{ areas: 650, values: 650 },
			],
		]),
	);
	assert.deepEqual(parseCoverage(formatCoverage(coverage)), coverage);
});

test("passes an atlas that matches the baseline, and one that gained", (context) => {
	const { root, coverage } = fixture(context, [77, 70]);
	writeCoverageBaseline(root, coverage);
	assert.deepEqual(verifyCoverage(root), { checked: 4, gains: [] });
	writeCoverageBaseline(
		root,
		new Map([...coverage, [group(SEATS_2019), { areas: 24, values: 48 }]]),
	);
	assert.deepEqual(verifyCoverage(root).gains, [
		`general-election, converted from ${SEATS_2019} for ${COUNCILS}: areas 24 to 77, values 48 to 147`,
	]);
});

test("fails when a conversion reaches fewer areas, or one measure of it does", (context) => {
	const before = fixture(context, [77, 70]).coverage;
	const fewer = fixture(context, [24, 24]);
	writeCoverageBaseline(fewer.root, before);
	assert.throws(
		() => verifyCoverage(fewer.root),
		/1 of 4 lines[^]*from constituency:2019-12-uk-bgc[^]*areas 77 to 24, values 147 to 48/,
	);
	const oneMeasure = fixture(context, [77, 24]);
	writeCoverageBaseline(oneMeasure.root, before);
	assert.throws(
		() => verifyCoverage(oneMeasure.root),
		/areas 77 to 77, values 147 to 101/,
	);
});

test("a line that is gone is a loss, worst first, and a new one is a gain", () => {
	const { losses, gains } = compareCoverage(
		new Map([
			["a\tpublished\t-\tx:1", { areas: 10, values: 10 }],
			["b\tpublished\t-\tx:1", { areas: 10, values: 10 }],
		]),
		new Map([
			["a\tpublished\t-\tx:1", { areas: 9, values: 9 }],
			["c\tpublished\t-\tx:1", { areas: 5, values: 5 }],
		]),
	);
	assert.deepEqual(losses, [
		"b, published for x:1: areas 10 to 0, values 10 to 0",
		"a, published for x:1: areas 10 to 9, values 10 to 9",
	]);
	assert.deepEqual(gains, [
		"c, published for x:1: areas 0 to 5, values 0 to 5",
	]);
});

test("refuses a baseline that is not one", () => {
	const text = formatCoverage(
		new Map([["a\tpublished\t-\tx:1", { areas: 1, values: 1 }]]),
	);
	assert.throws(() => parseCoverage(""), /does not start/);
	assert.throws(() => parseCoverage(`${text}a\tb\n`), /bad line/);
	assert.throws(
		() => parseCoverage(`${text}a\tpublished\t-\tx:1\t2\t2\n`),
		/repeats a line/,
	);
});
