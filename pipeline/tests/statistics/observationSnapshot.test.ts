import {
	atlasBaseDatabasePath,
	buildDirectory,
	statisticsReadPathPath,
} from "@uk-data-atlas/atlas-db";
import {
	measureSeriesSourceKey,
	type DataCatalog,
	type StatisticsReadPath,
} from "@uk-data-atlas/measures";
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
	observationSnapshotIdentity,
	observationSnapshotPath,
	publishObservationSnapshot,
	readObservationSnapshot,
	writeObservationSnapshot,
} from "../../src/statistics/observationSnapshot.ts";
import { statisticsArtifactReader } from "../../src/statistics/statisticsArtifacts.ts";

const series = { measure: "count", dimensions: {} };
const source = {
	datasetId: "dataset",
	sourceGeography: { type: "ward", boundaryYear: 2024 },
	periods: ["2024"],
};
const catalog = {
	contentHash: "catalog",
	datasets: [{ id: source.datasetId }],
	measures: [{ id: "count", series, sources: [source] }],
} as unknown as DataCatalog;
const readPath: StatisticsReadPath = {
	schemaVersion: 1,
	dataCatalogHash: catalog.contentHash,
	series: {
		[measureSeriesSourceKey(series, catalog.measures[0]!.sources[0]!)]: {
			datasetId: source.datasetId,
			measure: "count",
			dimensions: {},
			geography: "ward",
		},
	},
	observations: {},
};

let root: string;
let database: DatabaseSync;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "observations-test-"));
	mkdirSync(buildDirectory(root), { recursive: true });
	writeFileSync(statisticsReadPathPath(root), JSON.stringify(readPath));
	database = new DatabaseSync(atlasBaseDatabasePath(root));
	database.exec(`
		CREATE TABLE series (id, dataset_id, measure_id, release_id, method);
		CREATE TABLE dataset (id, slug);
		CREATE TABLE measure (id, slug);
		CREATE TABLE area_release (id, geography);
		CREATE TABLE series_member (series_id, dimension_id, member_id);
		CREATE TABLE dimension (id, slug);
		CREATE TABLE dimension_member (id, code);
		CREATE TABLE observation (series_id, area_version_id, period_id, value, lower, upper, status_id);
		CREATE TABLE area_version (id, area_id);
		CREATE TABLE area (id, code);
		CREATE TABLE period (id, label);
		CREATE TABLE status (id, slug);
		INSERT INTO series VALUES (1, 1, 1, 1, 'published');
		INSERT INTO dataset VALUES (1, 'dataset');
		INSERT INTO measure VALUES (1, 'count');
		INSERT INTO area_release VALUES (1, 'ward');
		INSERT INTO area_version VALUES (1, 1);
		INSERT INTO area VALUES (1, 'ward-code');
		INSERT INTO period VALUES (1, '2024');
		INSERT INTO status VALUES (1, 'observed');
		INSERT INTO observation VALUES (1, 1, 1, 7, NULL, NULL, 1);
	`);
});

afterEach(() => {
	database.close();
	rmSync(root, { force: true, recursive: true });
});

function stageSnapshot() {
	const staged = mkdtempSync(join(buildDirectory(root), "staged-"));
	const writer = writeObservationSnapshot(staged);
	const text = statisticsArtifactReader(
		database,
		catalog,
		readPath,
		undefined,
		writer,
	)("count", catalog.measures[0]!.sources[0]!);
	const index = {
		identity: observationSnapshotIdentity(root)!,
		entries: writer.entries,
	};
	return { staged, index, text };
}

function readArtifact(path = readPath) {
	const snapshot = readObservationSnapshot(
		observationSnapshotPath(root),
		observationSnapshotIdentity(root),
	);
	return statisticsArtifactReader(
		database,
		catalog,
		path,
		undefined,
		snapshot,
	)("count", catalog.measures[0]!.sources[0]!);
}

test("reuses canonical text only after publication", () => {
	const { staged, index, text } = stageSnapshot();
	const prepare = vi.spyOn(database, "prepare");
	expect(readArtifact()).toBe(text);
	expect(prepare).toHaveBeenCalled();
	prepare.mockClear();

	publishObservationSnapshot(staged, observationSnapshotPath(root), index);
	expect(readArtifact()).toBe(text);
	expect(prepare).not.toHaveBeenCalled();
});

test.each(["missing", "incomplete"] as const)(
	"rebuilds a %s block from SQLite",
	(state) => {
		const { staged, index, text } = stageSnapshot();
		const destination = observationSnapshotPath(root);
		publishObservationSnapshot(staged, destination, index);
		const block = join(destination, Object.keys(index.entries)[0]!);
		if (state === "missing") unlinkSync(block);
		else writeFileSync(block, text.slice(0, -2));

		const prepare = vi.spyOn(database, "prepare");
		expect(readArtifact()).toBe(text);
		expect(prepare).toHaveBeenCalled();
	},
);

test("rebuilds from SQLite after the database changes", () => {
	const { staged, index, text } = stageSnapshot();
	publishObservationSnapshot(staged, observationSnapshotPath(root), index);
	database.exec("UPDATE observation SET value = 9");
	const updated = readArtifact();
	expect(updated).not.toBe(text);
	expect(JSON.parse(updated).periods[0].records[0].value).toBe(9);
});

test("rebuilds after a read-path change", () => {
	const { staged, index, text } = stageSnapshot();
	publishObservationSnapshot(staged, observationSnapshotPath(root), index);
	writeFileSync(
		statisticsReadPathPath(root),
		JSON.stringify(readPath, null, 2),
	);
	const prepare = vi.spyOn(database, "prepare");
	expect(readArtifact()).toBe(text);
	expect(prepare).toHaveBeenCalled();
});

test("looks up the full selector even within the same generation", () => {
	const { staged, index } = stageSnapshot();
	publishObservationSnapshot(staged, observationSnapshotPath(root), index);
	const key = Object.keys(readPath.series!)[0]!;
	const altered = {
		...readPath,
		series: {
			[key]: {
				...readPath.series![key]!,
				dimensions: { sex: "female" },
			},
		},
	};
	expect(() => readArtifact(altered)).toThrow("No statistics series matches");
});

test("preserves UTF-8 when a record crosses a write boundary", () => {
	const staged = mkdtempSync(join(buildDirectory(root), "staged-"));
	const writer = writeObservationSnapshot(staged);
	const text = `${"a".repeat(64 * 1024 - 1)}🌍\n`;
	writer.write("block", text);
	const directory = observationSnapshotPath(root);
	const identity = observationSnapshotIdentity(root)!;
	publishObservationSnapshot(staged, directory, {
		identity,
		entries: writer.entries,
	});
	expect(readObservationSnapshot(directory, identity)?.read?.("block")).toBe(
		text,
	);
});
