import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "vitest";
import { closeAllReadOnlyDatabases } from "@uk-data-atlas/atlas-db";
import { writeDatasetManifest } from "../../src/precompile/datasetManifest.ts";
import { publishDatasets } from "../../src/precompile/publishDatasets.ts";
import {
	payloadTable,
	writeBuildMetadata,
} from "../../src/storage/buildMetadataWriter.ts";
import type {
	CatalogueDefinition,
	CompiledDatasets,
} from "../../src/precompile/types.ts";

test("publishes from base-database metadata and loads regional payloads lazily", async () => {
	const root = mkdtempSync(join(tmpdir(), "dataset-publish-"));
	const dir = join(root, "data/build");
	mkdirSync(dir, { recursive: true });
	const db = new DatabaseSync(join(dir, "atlas-base.sqlite"));
	try {
		db.exec("CREATE TABLE dataset (slug TEXT)");
		const manifest = {
			datasets: [
				{
					type: "sample",
					output: "sample",
					compiled: { sha256: "data", bytes: 4 },
				},
			],
		};
		const compiled = join(dir, "datasets");
		mkdirSync(compiled);
		const record = (fingerprint: string, sha256 = "data") =>
			writeDatasetManifest(
				[
					{
						type: "sample",
						compiled: { sha256 },
						fingerprint,
					},
				],
				compiled,
			);
		await record("v1");
		const payload = { 2024: { data: { A: { value: 1 } } } };
		writeBuildMetadata(join(dir, "atlas-base.sqlite"), {
			payload: payloadTable([
				["dataset-manifest", JSON.stringify(manifest)],
				["dataset:sample", JSON.stringify(payload)],
			]),
			dataset_build: {
				columns: [
					"slug TEXT",
					"compiled_type TEXT",
					"compiled_sha256 TEXT",
					"payload_id TEXT",
				],
				rows: [["sample", "sample", "hash", "dataset:sample"]],
			},
		});
		db.exec("INSERT INTO dataset VALUES ('sample')");
		const definition = {
			type: "sample",
			precompiledFile: "sample",
			payload: { regionChunks: { kind: "regional" } },
		} as unknown as CatalogueDefinition;
		const loaded: CompiledDatasets = new Map();
		expect(
			await publishDatasets([definition], loaded, { sample: "v1" }, root),
		).toEqual([{ ...manifest.datasets[0], fingerprint: "v1" }]);
		expect(loaded.has("sample")).toBe(true);
		expect(await loaded.get("sample")!.load()).toEqual(payload);
		await expect(
			publishDatasets([definition], new Map(), { sample: "old" }, root),
		).rejects.toThrow(/out of date/);
		// The database holds an earlier output than the one last compiled.
		await record("v2", "newer data");
		await expect(
			publishDatasets([definition], new Map(), { sample: "v2" }, root),
		).rejects.toThrow(/out of date/);
	} finally {
		closeAllReadOnlyDatabases();
		db.close();
		rmSync(root, { recursive: true, force: true });
	}
});
