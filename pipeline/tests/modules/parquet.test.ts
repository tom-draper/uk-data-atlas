import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DuckDBInstance } from "@duckdb/node-api";
import { afterEach, expect, it } from "vitest";
import { exportParquet } from "../../src/modules/parquet.ts";

const folders: string[] = [];
afterEach(() => {
	for (const folder of folders.splice(0))
		rmSync(folder, { recursive: true, force: true });
});

it("writes coded columns as their names and leaves other tables as stored", async () => {
	const folder = mkdtempSync(join(tmpdir(), "parquet-"));
	folders.push(folder);
	const sqlite = join(folder, "module.sqlite");
	const database = new DatabaseSync(sqlite);
	database.exec(`
		CREATE TABLE series_gap (series_id INTEGER, area_version_id INTEGER, period_id INTEGER, reason INTEGER);
		INSERT INTO series_gap VALUES (1, 10, 100, 2), (1, 11, 100, 10);
		CREATE TABLE crosswalk_edge (crosswalk_id INTEGER, from_version_id INTEGER, to_version_id INTEGER, relation INTEGER, change INTEGER);
		INSERT INTO crosswalk_edge VALUES (1, 10, 20, 2, NULL), (1, 11, 21, NULL, 3);
		CREATE TABLE plain (id INTEGER, code INTEGER);
		INSERT INTO plain VALUES (1, 2);
	`);
	database.close();
	await exportParquet(sqlite, join(folder, "parquet"), [
		"series_gap",
		"crosswalk_edge",
		"plain",
	]);
	const instance = await DuckDBInstance.create(":memory:");
	const connection = await instance.connect();
	const read = async (table: string) =>
		(
			await connection.runAndReadAll(
				`SELECT * FROM read_parquet('${join(folder, "parquet", `${table}.parquet`)}')`,
			)
		).getRowObjectsJson();
	try {
		expect(await read("series_gap")).toEqual([
			{
				series_id: "1",
				area_version_id: "10",
				period_id: "100",
				reason: "unmeasured-split",
			},
			{
				series_id: "1",
				area_version_id: "11",
				period_id: "100",
				reason: "no-denominator",
			},
		]);
		expect(await read("crosswalk_edge")).toEqual([
			{
				crosswalk_id: "1",
				from_version_id: "10",
				to_version_id: "20",
				relation: "straddles",
				change: null,
			},
			{
				crosswalk_id: "1",
				from_version_id: "11",
				to_version_id: "21",
				relation: null,
				change: "merged",
			},
		]);
		expect(await read("plain")).toEqual([{ id: "1", code: "2" }]);
	} finally {
		connection.closeSync();
		instance.closeSync();
	}
});
