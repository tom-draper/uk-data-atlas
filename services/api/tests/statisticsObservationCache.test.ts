import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "vitest";
import { type DataCatalog } from "@uk-data-atlas/catalogue/node";
import {
	readMeasureObservations,
	ObservationCache,
	indexStatisticsSeries,
	measureSeriesSourceKey,
	type StatisticsReadPath,
	measureSeriesKey,
	observationsFor,
	observationTextOf,
	seriesObservationFor,
} from "@uk-data-atlas/measures";

test("indexes each shared table column by its series and source", () => {
	const source = {
		datasetId: "census",
		sourceGeography: { type: "ward" as const, boundaryYear: 2021 },
		observationArtifact: "shared-table",
	};
	const catalog = {
		measures: [
			{ id: "first", sources: [source] },
			{ id: "second", sources: [source] },
		],
	} as unknown as DataCatalog;
	const selector = {
		kind: "measure-table" as const,
		id: "shared-table",
		datasetId: "census",
		geography: "ward",
		boundaryYear: 2021,
		period: "2021",
		measures: ["first", "second"],
		columns: [],
	};
	const readPath: StatisticsReadPath = {
		schemaVersion: 1,
		dataCatalogHash: "fixture",
		statistics: { "shared-table": selector },
		observations: {},
	};
	const identities = {
		first: { measure: "residents", dimensions: { sex: "female" } },
		second: { measure: "residents", dimensions: { sex: "male" } },
	};
	const identityFor = (id: string) =>
		identities[id as keyof typeof identities];
	const indexed = indexStatisticsSeries(catalog, readPath, identityFor);
	assert.deepEqual(
		indexed[measureSeriesSourceKey(identities.first, source)],
		selector,
	);
	assert.deepEqual(
		indexed[measureSeriesSourceKey(identities.second, source)],
		selector,
	);
	assert.equal(Object.keys(indexed).length, 2);
	assert.throws(
		() => indexStatisticsSeries(catalog, readPath, () => identities.first),
		/Duplicate statistics series source/,
	);
	assert.throws(
		() => indexStatisticsSeries(catalog, readPath, () => undefined),
		/Missing series identity/,
	);
	assert.throws(
		() =>
			indexStatisticsSeries(
				catalog,
				{ ...readPath, statistics: {} },
				identityFor,
			),
		/Missing statistics selector/,
	);
});

test("reads catalogue observations from statistics without legacy tables", (context) => {
	const root = mkdtempSync(join(tmpdir(), "statistics-observation-cache-"));
	context.onTestFinished(() =>
		rmSync(root, { recursive: true, force: true }),
	);
	mkdirSync(join(root, "data/build"), { recursive: true });
	const database = new DatabaseSync(join(root, "data/build/atlas.sqlite"));
	database.exec(`
		CREATE TABLE dataset (id INTEGER, slug TEXT);
		CREATE TABLE measure (id INTEGER, slug TEXT);
		CREATE TABLE series (id INTEGER, dataset_id INTEGER, measure_id INTEGER, release_id INTEGER, method TEXT NOT NULL DEFAULT 'published');
		CREATE TABLE area_release (id INTEGER, geography TEXT, release TEXT);
		CREATE TABLE dimension (id INTEGER, slug TEXT);
		CREATE TABLE dimension_member (id INTEGER, code TEXT);
		CREATE TABLE series_member (series_id INTEGER, dimension_id INTEGER, member_id INTEGER);
		CREATE TABLE area (id INTEGER, code TEXT);
		CREATE TABLE area_version (id INTEGER, area_id INTEGER);
		CREATE TABLE period (id INTEGER, label TEXT);
		CREATE TABLE status (id INTEGER, slug TEXT);
		CREATE TABLE observation (series_id INTEGER, area_version_id INTEGER, period_id INTEGER, value REAL, lower REAL, upper REAL, status_id INTEGER);
		INSERT INTO dataset VALUES (1, 'fixture');
		INSERT INTO measure VALUES (1, 'count');
		INSERT INTO area_release VALUES (1, 'ward', '2024');
		INSERT INTO series (id, dataset_id, measure_id, release_id) VALUES (1, 1, 1, 1);
		INSERT INTO area VALUES (1, 'E1');
		INSERT INTO area_version VALUES (1, 1);
		INSERT INTO period VALUES (1, '2024');
		INSERT INTO status VALUES (1, 'observed');
		INSERT INTO observation VALUES (1, 1, 1, 42, NULL, NULL, 1);
	`);
	database.close();
	const identity = { measure: "count", dimensions: { kind: "all" } };
	const catalog = {
		contentHash: "fixture-hash",
		measures: [
			{
				id: "count",
				series: identity,
				sources: [
					{
						datasetId: "fixture",
						periods: ["2024"],
						sourceGeography: { type: "ward", boundaryYear: 2024 },
					},
				],
			},
		],
	} as unknown as DataCatalog;
	const readPath: StatisticsReadPath = {
		schemaVersion: 1,
		dataCatalogHash: "fixture-hash",
		statistics: {
			"count-observations": {
				datasetId: "fixture",
				measure: "count",
				dimensions: {},
				geography: "ward",
			},
		},
		observations: {},
	};
	const source = catalog.measures[0]!.sources[0]!;
	const key = measureSeriesSourceKey(identity, source);
	const initialReadPath = {
		...readPath,
		series: { [key]: readPath.statistics!["count-observations"]! },
	};
	assert.throws(
		() => readMeasureObservations(root, catalog, 0, readPath),
		/Missing statistics selector/,
	);
	const [view] = readMeasureObservations(root, catalog, 0, initialReadPath);
	assert.deepEqual(view?.periods[0]?.records, [
		{ areaCode: "E1", value: 42, status: "observed" },
	]);
	const [cached] = readMeasureObservations(
		root,
		catalog,
		4096,
		initialReadPath,
	);
	assert.deepEqual(cached?.periods[0]?.records[0], {
		areaCode: "E1",
		value: 42,
		status: "observed",
	});
	const canonicalReadPath = {
		...readPath,
		statistics: {
			"count-observations": {
				datasetId: "fixture",
				measure: "not-the-stored-measure",
				dimensions: {},
				geography: "ward",
			},
		},
		series: { [key]: readPath.statistics!["count-observations"]! },
	};
	const canonicalArtifacts = readMeasureObservations(
		root,
		catalog,
		0,
		canonicalReadPath,
	);
	const [canonical] = canonicalArtifacts;
	assert.equal(
		observationsFor("count", source, "2024", {
			measureObservations: canonicalArtifacts,
		}),
		undefined,
	);
	assert.equal(
		seriesObservationFor(
			canonicalArtifacts,
			measureSeriesKey(identity),
			source,
		),
		canonical,
	);
	assert.equal(
		seriesObservationFor(canonicalArtifacts, measureSeriesKey(identity), {
			...source,
			datasetId: "other",
		}),
		undefined,
	);
	assert.deepEqual(
		observationsFor("unused", source, "2024", {
			measureObservations: canonicalArtifacts,
			seriesKey: measureSeriesKey(identity),
		})?.recordFor("E1"),
		{ areaCode: "E1", value: 42, status: "observed" },
	);
	assert.equal(
		JSON.parse(observationTextOf(canonical!)!).measureId,
		catalog.measures[0]!.id,
	);
	assert.equal(canonical!.measureId, catalog.measures[0]!.id);
	const tableSelector = {
		kind: "measure-table" as const,
		id: "census-table",
		datasetId: "fixture",
		geography: "ward",
		boundaryYear: 2024,
		period: "2024",
		measures: [catalog.measures[0]!.id],
		columns: [{ measure: "count", dimensions: {} }],
	};
	const tableViews = readMeasureObservations(root, catalog, 4096, {
		...canonicalReadPath,
		series: { [key]: tableSelector },
	});
	assert.deepEqual(tableViews[0]!.periods[0]!.records, [
		{ areaCode: "E1", value: 42, status: "observed" },
	]);
	// A table names its columns by public measure id, never by series key.
	assert.deepEqual(JSON.parse(observationTextOf(tableViews[0]!)!).measures, [
		catalog.measures[0]!.id,
	]);
	const cache = new ObservationCache();
	const databasePath = join(root, "data/build/atlas.sqlite");
	cache.bindCatalogue(databasePath, catalog, canonicalReadPath);
	assert.equal(cache.has(databasePath, key), true);
	assert.equal(cache.has(databasePath, "count-observations"), false);
	assert.deepEqual(canonical?.periods[0]?.records[0], {
		areaCode: "E1",
		value: 42,
		status: "observed",
	});
	const [canonicalOnly] = readMeasureObservations(root, catalog, 0, {
		...canonicalReadPath,
		statistics: undefined,
	});
	assert.deepEqual(canonicalOnly?.periods[0]?.records[0], {
		areaCode: "E1",
		value: 42,
		status: "observed",
	});
	const embeddedCatalog = {
		...catalog,
		measures: catalog.measures.map((measure) => ({
			...measure,
			series: identity,
		})),
	};
	const embedded = readMeasureObservations(
		root,
		embeddedCatalog,
		0,
		canonicalReadPath,
	);
	assert.deepEqual(
		observationsFor("wrong-id", source, "2024", {
			measureObservations: embedded,
			seriesKey: measureSeriesKey(identity),
		})?.recordFor("E1"),
		{ areaCode: "E1", value: 42, status: "observed" },
	);
	assert.throws(
		() =>
			readMeasureObservations(root, catalog, 0, {
				...canonicalReadPath,
				series: {},
			}),
		/Missing statistics selector/,
	);
	assert.throws(
		() =>
			readMeasureObservations(
				root,
				{
					...catalog,
					measures: catalog.measures.map((measure) => ({
						...measure,
						series: undefined,
					})),
				},
				0,
				canonicalReadPath,
			),
		/Missing series identity/,
	);
	const update = new DatabaseSync(join(root, "data/build/atlas.sqlite"));
	update.exec("UPDATE observation SET value = 43");
	update.close();
	// A rewritten database drops what the cache read from it.
	assert.deepEqual(cached?.periods[0]?.records[0], {
		areaCode: "E1",
		value: 43,
		status: "observed",
	});
	assert.deepEqual(view?.periods[0]?.records[0], {
		areaCode: "E1",
		value: 43,
		status: "observed",
	});
	assert.throws(
		() =>
			readMeasureObservations(root, catalog, 0, {
				...initialReadPath,
				observations: { extra: "missing" },
			}),
		/unsupported observation artifacts/,
	);
});
