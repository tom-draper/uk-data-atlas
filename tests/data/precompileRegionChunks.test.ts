import { mkdtemp, readFile, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { expect, it } from "vitest";
import { writeDatasetRegionChunks } from "../../pipeline/src/precompile/datasetRegionChunks.ts";
import type { DatasetPayloadLayout } from "@uk-data-atlas/datasets";

it("loads regional payloads only when writing their chunks", async () => {
	const root = await mkdtemp(join(tmpdir(), "precompile-chunks-"));
	const layout: DatasetPayloadLayout = {
		regionChunks: { kind: "regional" },
	};
	const payload = {
		"2025": {
			data: {
				S01: { ladCode: "S12000001", value: 10 },
				W01: { ladCode: "W06000001", value: 20 },
			},
			results: { S01: [10], W01: [20] },
		},
	};
	const chunkPath = (file: string, region: string) =>
		join(
			root,
			"public",
			"data",
			"datasets",
			"chunks",
			file,
			`${region}.json`,
		);
	const loaded: string[] = [];
	try {
		await writeDatasetRegionChunks({
			root,
			core: { version: 1, byCode: {}, nameIndex: {}, namedLocations: {} },
			datasets: new Map([
				[
					"first",
					{
						layout,
						load: async () => {
							loaded.push("first");
							return payload;
						},
					},
				],
				[
					"second",
					{
						layout,
						load: async () => {
							expect(
								JSON.parse(
									await readFile(
										chunkPath("first", "Wales"),
										"utf8",
									),
								),
							).toEqual({
								"2025": {
									// Chunk records are written as columns.
									dataColumns: {
										codes: ["W01"],
										fields: ["ladCode", "value"],
										keyFields: [],
										values: [["W06000001"], [20]],
									},
									results: { W01: [20] },
								},
							});
							loaded.push("second");
							return payload;
						},
					},
				],
				[
					"unchunked",
					{
						load: async () => {
							throw new Error(
								"Unchunked payload should not be loaded",
							);
						},
					},
				],
			]),
		});
		expect(loaded).toEqual(["first", "second"]);
		expect(
			JSON.parse(await readFile(chunkPath("second", "Scotland"), "utf8")),
		).toEqual({
			"2025": {
				dataColumns: {
					codes: ["S01"],
					fields: ["ladCode", "value"],
					keyFields: [],
					values: [["S12000001"], [10]],
				},
				results: { S01: [10] },
			},
		});
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

it("gives each chunk only its own region's authority summaries", async () => {
	const root = await mkdtemp(join(tmpdir(), "precompile-chunks-"));
	const write = (ladStats: Record<string, unknown>) =>
		writeDatasetRegionChunks({
			root,
			core: { version: 1, byCode: {}, nameIndex: {}, namedLocations: {} },
			datasets: new Map([
				[
					"index",
					{
						layout: {
							regionChunks: {
								kind: "regional" as const,
								localAuthorityFields: ["ladStats"],
							},
						},
						load: async () => ({
							"2025": {
								data: { W01: { ladCode: "W06000001" } },
								ladStats,
							},
						}),
					},
				],
			]),
		});
	const statsIn = async (region: string) =>
		JSON.parse(
			await readFile(
				join(
					root,
					"public/data/datasets/chunks/index",
					`${region}.json`,
				),
				"utf8",
			),
		)["2025"].ladStats;
	try {
		await write({
			S12000001: { areaCount: 1 },
			W06000001: { areaCount: 2 },
		});
		expect(await statsIn("Scotland")).toEqual({
			S12000001: { areaCount: 1 },
		});
		expect(await statsIn("Wales")).toEqual({ W06000001: { areaCount: 2 } });
		expect(await statsIn("Northern Ireland")).toEqual({});
		await expect(write({ E99999999: { areaCount: 1 } })).rejects.toThrow(
			"authority E99999999 has no region",
		);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
