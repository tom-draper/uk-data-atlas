import { resolve as resolveRepositoryRoot } from "node:path";
import { readSqliteAreaCodes, readSqliteAreas } from "@uk-data-atlas/areas";
import { IdRegistries, areaTables } from "./pipelineFixtures";
import { emptyCrosswalkAreas } from "./helpers/sqliteAreas";
import assert from "node:assert/strict";
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "vitest";
import { crosswalkTables } from "./pipelineFixtures";
import {
	readCrosswalkInventory,
	readCrosswalkLookup,
} from "@uk-data-atlas/relationships";
import { writeSqliteIndex } from "./pipelineFixtures";
import { crosswalkArtifact, crosswalkInventory } from "./routeFixtures";
import {
	artifactDirectory,
	buildMetadataPathOf,
} from "@uk-data-atlas/atlas-db";
import {
	buildModuleManifests,
	CORE_COMPATIBILITY_KEY,
} from "@uk-data-atlas/datasets/registry";
import {
	buildModuleDatabase,
	sqlitePath,
} from "../../../pipeline/src/modules/buildModules";
import {
	assembleModules,
	manifestFilePath,
} from "../../../pipeline/src/modules/assembleModules";
import {
	route,
	registry,
	geographyInventory,
	areaLookup,
} from "./routeFixtures";

test("crosswalk edges rebuild artifacts with zero weights, labels and empty targets", async (context) => {
	const root = mkdtempSync(join(tmpdir(), "atlas-crosswalks-"));
	context.onTestFinished(() =>
		rmSync(root, { recursive: true, force: true }),
	);
	const apiRoot = join(root, "services/api");
	const directory = join(
		artifactDirectory(resolveRepositoryRoot(apiRoot, "../..")),
		"crosswalks",
	);
	mkdirSync(directory, { recursive: true });
	mkdirSync(join(root, "data/build"), { recursive: true });
	const weighting = {
		status: "provided",
		basis: "population",
		normalisation: "per-source",
		population: "Census 2021 usual residents",
		date: "2021-03-21",
		blocks: { geography: "lsoa", boundaryRelease: "2021" },
	} as const;
	const records = [
		{
			source: { code: "A", labels: [], population: 3, coverage: 0 },
			targets: [],
		},
		{
			source: {
				code: "B",
				labels: ["B", "Bee"],
				population: 5,
				coverage: 1,
			},
			targets: [
				{
					code: "X",
					labels: ["X"],
					weight: 1,
					population: 5,
					overlapAreaM2: 10,
				},
				{
					code: "Y",
					labels: [],
					weight: 0,
					population: 0,
					sourceShare: 0,
					targetShare: 0,
					overlapAreaM2: 0,
				},
			],
		},
	];
	const artifact = { ...crosswalkArtifact, weighting, records };
	const artifacts = [
		artifact,
		{
			...crosswalkArtifact,
			id: "another-crosswalk",
			records: [
				{ source: { code: "A2", labels: [] }, targets: [] },
				{
					source: { code: "B", labels: ["different"] },
					targets: [
						{
							code: "Y",
							labels: [],
							change: "split",
							containedShare: 0.75,
							outsideWidthM: 12,
							match: "same-code",
							widestDifferenceM: 8,
							claimedDifferenceM: 4,
							sourceShare: 0.25,
							targetShare: 0.5,
							overlapAreaM2: 20,
						},
					],
				},
			],
		},
	];
	const inventory = {
		...crosswalkInventory,
		crosswalks: artifacts.map((value) => ({
			...crosswalkInventory.crosswalks[0],
			id: value.id,
			weighting: value.weighting,
			recordCount: value.records.length,
			artifact: `crosswalks/${value.id}.json`,
		})),
	};
	writeFileSync(
		join(
			artifactDirectory(resolveRepositoryRoot(apiRoot, "../..")),
			"crosswalk-inventory.json",
		),
		JSON.stringify(inventory),
	);
	const input = join(directory, `${artifact.id}.json`);
	for (const value of artifacts)
		writeFileSync(
			join(directory, `${value.id}.json`),
			JSON.stringify(value),
		);
	emptyCrosswalkAreas(
		artifactDirectory(resolveRepositoryRoot(apiRoot, "../..")),
		inventory,
	);
	const areaInventoryPath = join(
		artifactDirectory(resolveRepositoryRoot(apiRoot, "../..")),
		"area-inventory.json",
	);
	const areaInventory = JSON.parse(readFileSync(areaInventoryPath, "utf8"));
	areaInventory.releases[0] = {
		...areaInventory.releases[0],
		status: "available",
		artifact: "source-areas.json",
		contentHash: "source-areas",
		recordCount: 1,
		codeProperty: "code",
		nameProperty: "name",
	};
	writeFileSync(areaInventoryPath, JSON.stringify(areaInventory));
	writeFileSync(
		join(
			artifactDirectory(resolveRepositoryRoot(apiRoot, "../..")),
			"source-areas.json",
		),
		JSON.stringify({
			schemaVersion: 1,
			contentHash: "source-areas",
			areas: [{ code: "B", name: "B", aliases: ["Bee"] }],
		}),
	);
	const path = join(root, "data/build/atlas.sqlite");
	const rebuild = () => {
		const ids = IdRegistries.memory();
		writeSqliteIndex(
			path,
			{},
			{
				...areaTables(
					artifactDirectory(resolveRepositoryRoot(apiRoot, "../..")),
					ids,
				),
				...crosswalkTables(
					artifactDirectory(resolveRepositoryRoot(apiRoot, "../..")),
					ids,
				),
			},
		);
	};
	rebuild();
	assert.equal(
		JSON.stringify(readCrosswalkInventory(root)),
		JSON.stringify(inventory),
	);
	assert.deepEqual(
		readCrosswalkLookup(root, inventory).get(artifact.id),
		artifact,
	);
	const expected = structuredClone(artifacts[1]!);
	expected.records[1]!.source.labels = ["B", "Bee"];
	assert.deepEqual(
		readCrosswalkLookup(root, inventory).get(expected.id),
		expected,
	);
	assert.deepEqual(readSqliteAreas(root, areaInventory.releases[0]), [
		{ code: "B", name: "B", aliases: ["Bee"] },
	]);
	assert.deepEqual(
		[...readSqliteAreaCodes(root, areaInventory.releases[0])],
		["B"],
	);
	assert.throws(
		() =>
			readSqliteAreaCodes(root, {
				...areaInventory.releases[0],
				recordCount: 2,
			}),
		/Invalid area release/,
	);
	const database = new DatabaseSync(path);
	try {
		const crosswalkColumns = database
			.prepare("PRAGMA table_info(crosswalk)")
			.all()
			.map((row) => row.name);
		assert.equal(crosswalkColumns.includes("header"), false);
		assert.equal(crosswalkColumns.includes("source_fields"), false);
		assert.equal(crosswalkColumns.includes("target_fields"), false);
		assert.equal(crosswalkColumns.includes("provenance"), true);
		const all = (sql: string) =>
			database
				.prepare(sql)
				.all()
				.map((row) => Object.values(row));
		assert.deepEqual(
			all(
				"SELECT crosswalk, from_code, to_code, change, basis, weight, overlap, source_share FROM v_crosswalk_edge ORDER BY crosswalk, from_code, to_code",
			),
			[
				[
					"another-crosswalk",
					"B",
					"Y",
					"split",
					null,
					null,
					null,
					null,
				],
				[
					"constituency-2010-to-2024",
					"B",
					"X",
					null,
					"population",
					1,
					5,
					null,
				],
				[
					"constituency-2010-to-2024",
					"B",
					"Y",
					null,
					"population",
					0,
					0,
					0,
				],
			],
		);
		// Overlap area is a check on a population-weighted crosswalk.
		assert.deepEqual(
			all(
				"SELECT overlap_area_m2 FROM crosswalk_edge_check ORDER BY to_version_id",
			),
			[[10], [0], [20]],
		);
		// Sources are stored only for coverage or an empty target list.
		assert.deepEqual(
			all(
				"SELECT c.slug, a.code, s.coverage FROM crosswalk_source s JOIN crosswalk c ON c.id = s.crosswalk_id JOIN area_version v ON v.id = s.from_version_id JOIN area a ON a.id = v.area_id ORDER BY 1, 2",
			),
			[
				["another-crosswalk", "A2", null],
				["constituency-2010-to-2024", "A", 0],
				["constituency-2010-to-2024", "B", 1],
			],
		);
		assert.equal(
			database
				.prepare(
					"SELECT name FROM sqlite_schema WHERE name = 'crosswalk_label'",
				)
				.get(),
			undefined,
		);
		assert.deepEqual(
			all(
				"SELECT a.code, v.population FROM area_version v JOIN area a ON a.id = v.area_id ORDER BY v.id",
			),
			[
				["B", 5],
				["A", 3],
				["X", null],
				["Y", null],
				["A2", null],
			],
		);
		assert.throws(
			() =>
				database
					.prepare(
						"UPDATE crosswalk_edge SET to_version_id = -1 WHERE crosswalk_id = 1",
					)
					.run(),
			/FOREIGN KEY/,
		);
		assert.throws(
			() => database.prepare("DELETE FROM crosswalk_edge").run(),
			/FOREIGN KEY/,
		);
		assert.throws(
			() =>
				database
					.prepare("UPDATE crosswalk_weight SET basis_id = 'unknown'")
					.run(),
			/FOREIGN KEY/,
		);
		assert.deepEqual(
			database.prepare("PRAGMA foreign_key_check").all(),
			[],
		);
	} finally {
		database.close();
	}
	// Assemble the real check table with a core copied from this serving fixture.
	const release = join(root, "release");
	mkdirSync(join(release, "sqlite"), { recursive: true });
	const corePath = join(release, sqlitePath("core"));
	copyFileSync(path, corePath);
	const core = new DatabaseSync(corePath);
	core.exec(`PRAGMA foreign_keys = OFF; DROP TABLE crosswalk_edge_check;
		CREATE TABLE module_info (key TEXT PRIMARY KEY, value TEXT);
		INSERT INTO module_info VALUES ('coreCompatibility', '${CORE_COMPATIBILITY_KEY}');
		CREATE TABLE module (id TEXT PRIMARY KEY, installed INTEGER);
		INSERT INTO module VALUES ('crosswalk-checks', 0);
		CREATE TABLE module_view (name TEXT, position INTEGER, sql TEXT, requires TEXT);`);
	core.close();
	const manifest = buildModuleManifests({ datasets: () => [] }).find(
		(item) => item.id === "crosswalk-checks",
	)!;
	buildModuleDatabase(path, manifest, join(release, sqlitePath(manifest.id)));
	writeFileSync(
		join(release, manifestFilePath(manifest.id)),
		JSON.stringify(manifest),
	);
	const assembled = join(root, "assembled.sqlite");
	await assembleModules({
		root: release,
		modules: [manifest.id],
		out: assembled,
	});
	// The reader checks each crosswalk against its build metadata, which the
	// assembled modules do not carry, so the serving fixture's file stands in.
	copyFileSync(buildMetadataPathOf(path), buildMetadataPathOf(assembled));
	const servingLookup = readCrosswalkLookup(root, inventory, 0, path);
	const assembledLookup = readCrosswalkLookup(root, inventory, 0, assembled);
	for (const item of inventory.crosswalks) {
		const url = `/v1/crosswalks/${item.id}/records`;
		const response = (lookup: typeof servingLookup) =>
			route(
				"GET",
				url,
				registry,
				geographyInventory,
				areaLookup,
				inventory,
				lookup,
			);
		assert.equal(
			JSON.stringify(response(assembledLookup)),
			JSON.stringify(response(servingLookup)),
		);
	}
	const before = readFileSync(path);
	const refuse = (value: object, message: RegExp) => {
		writeFileSync(input, JSON.stringify(value));
		assert.throws(rebuild, message);
		assert.deepEqual(readFileSync(path), before);
	};
	const withSource = (source: object) => ({
		...artifact,
		records: [records[0], { ...records[1], source }],
	});
	for (const [source, message] of [
		[
			{ code: "B", labels: [123], population: 5, coverage: 1 },
			/Invalid crosswalk area/,
		],
		[
			{
				code: "B",
				labels: ["B"],
				population: 5,
				coverage: 1,
				unknown: 1,
			},
			/Unknown crosswalk endpoint field unknown/,
		],
	] as const)
		refuse(withSource(source), message);
	// Another crosswalk giving the same source a different population.
	writeFileSync(input, JSON.stringify(artifact));
	const other = join(directory, `${artifacts[1].id}.json`);
	writeFileSync(
		other,
		JSON.stringify({
			...artifacts[1],
			records: [
				{
					source: { code: "A2", labels: [] },
					targets: [],
				},
				{
					source: { code: "B", labels: ["B"], population: 6 },
					targets: [],
				},
			],
		}),
	);
	assert.throws(rebuild, /Conflicting crosswalk area fact/);
	assert.deepEqual(readFileSync(path), before);
	writeFileSync(other, JSON.stringify(artifacts[1]));
	refuse(
		{ ...artifact, records: [records[1], records[0]] },
		/not in source code order/,
	);
	refuse(
		{
			...artifact,
			records: [
				records[0],
				{ ...records[1], targets: [...records[1].targets].reverse() },
			],
		},
		/not in code order/,
	);

	refuse(
		{
			...artifact,
			records: [
				records[0],
				{
					...records[1],
					targets: [{ code: "X", labels: ["X"], population: 5 }],
				},
			],
		},
		/target without a weight/,
	);
	writeFileSync(input, JSON.stringify(artifact));
	writeFileSync(
		areaInventoryPath,
		JSON.stringify({ ...areaInventory, releases: [] }),
	);
	assert.throws(rebuild, /Missing crosswalk area release/);
	writeFileSync(areaInventoryPath, JSON.stringify(areaInventory));
	refuse({ ...artifact, contentHash: "stale" }, /Invalid crosswalk artifact/);
	refuse({ ...artifact, quality: "derived" }, /inconsistent quality/);
	rmSync(artifactDirectory(resolveRepositoryRoot(apiRoot, "../..")), {
		recursive: true,
	});
	assert.deepEqual(
		readCrosswalkLookup(root, inventory).get(artifact.id),
		artifact,
	);
});
