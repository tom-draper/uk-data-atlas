import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DuckDBInstance } from "@duckdb/node-api";
import { afterEach, expect, it } from "vitest";
import {
	listParquet,
	renderDuckdbViews,
} from "../../src/modules/duckdbViews.ts";
import { exportParquet } from "../../src/modules/parquet.ts";

const folders: string[] = [];
afterEach(() => {
	for (const folder of folders.splice(0))
		rmSync(folder, { recursive: true, force: true });
});

it("derives area_hierarchy from the crosswalk Parquet files", async () => {
	const root = mkdtempSync(join(tmpdir(), "duckdb-views-"));
	folders.push(root);
	const sqlite = join(root, "core.sqlite");
	const database = new DatabaseSync(sqlite);
	database.exec(`
		CREATE TABLE crosswalk (id INTEGER PRIMARY KEY, method TEXT, purpose TEXT, from_release_id INTEGER, to_release_id INTEGER);
		INSERT INTO crosswalk VALUES (1, 'clean-containment', NULL, 10, 20), (2, 'area-overlap', NULL, 10, 20);
		CREATE TABLE crosswalk_edge (crosswalk_id INTEGER, from_version_id INTEGER, to_version_id INTEGER, relation INTEGER, change INTEGER);
		INSERT INTO crosswalk_edge VALUES (1, 100, 200, 1, NULL), (2, 101, 200, 2, NULL);
	`);
	database.close();
	await exportParquet(sqlite, join(root, "core", "parquet"), [
		"crosswalk",
		"crosswalk_edge",
	]);
	const views = renderDuckdbViews(listParquet(root));
	const instance = await DuckDBInstance.create(":memory:");
	const connection = await instance.connect();
	try {
		await connection.run(`SET file_search_path = '${root}'; ${views}`);
		expect(
			(
				await connection.runAndReadAll("SELECT * FROM area_hierarchy")
			).getRowObjectsJson(),
		).toEqual([
			{
				child_version_id: "100",
				parent_version_id: "200",
				crosswalk_id: "1",
				accuracy: "exact",
				child_release_id: "10",
				parent_release_id: "20",
			},
		]);
	} finally {
		connection.closeSync();
		instance.closeSync();
	}
	expect(renderDuckdbViews(["core/parquet/crosswalk.parquet"])).not.toContain(
		"area_hierarchy",
	);
});
