import assert from "node:assert/strict";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { gunzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import {
	cachedEvidenceMeasure,
	removeUnlistedEvidenceDocuments,
	writeEvidenceDocument,
} from "../../src/evidence/evidenceDocumentStore";
import { buildEvidenceMeasure } from "../../src/evidence/buildEvidenceMeasure";
import { sha256 } from "@uk-data-atlas/artifacts";
import type { MeasureReconciliation } from "@uk-data-atlas/measures";

test("writes published evidence and reuses only matching cached inputs", () => {
	const directory = mkdtempSync(join(tmpdir(), "evidence-store-"));
	try {
		const data = {
			compilerHash: "compiler",
			inputsHash: "inputs",
			boundaryYear: 2021,
		};
		const document = writeEvidenceDocument(
			directory,
			"measure-example",
			data,
		);
		assert.equal(document.artifact, "documents/measure-example.json.gz");
		const path = join(directory, document.artifact);
		const stored = readFileSync(path);
		assert.equal(stored[9], 3, "gzip OS byte is pinned to Unix");
		assert.equal(document.gzipBytes, statSync(path).size);
		const body = gunzipSync(stored).toString("utf8");
		assert.equal(
			body,
			'{"schemaVersion":1,"data":{"compilerHash":"compiler","inputsHash":"inputs","codeYear":2021}}\n',
		);
		assert.equal(document.bytes, Buffer.byteLength(body));
		assert.equal(document.contentHash, sha256(body));
		assert.deepEqual(
			cachedEvidenceMeasure(directory, "example", "inputs", "compiler"),
			document,
		);
		assert.equal(
			cachedEvidenceMeasure(directory, "example", "changed", "compiler"),
			undefined,
		);
		assert.equal(
			cachedEvidenceMeasure(directory, "example", "inputs", "changed"),
			undefined,
		);
		assert.equal(
			cachedEvidenceMeasure(directory, "missing", "inputs", "compiler"),
			undefined,
		);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test("removes documents the manifest no longer lists", () => {
	const directory = mkdtempSync(join(tmpdir(), "evidence-store-"));
	try {
		const kept = writeEvidenceDocument(directory, "corrections", {});
		writeEvidenceDocument(directory, "measure-retired", {});
		mkdirSync(join(directory, "documents"), { recursive: true });
		writeFileSync(join(directory, "documents/corrections.json"), "{}");
		assert.equal(removeUnlistedEvidenceDocuments(directory, [kept]), 2);
		assert.deepEqual(readdirSync(join(directory, "documents")), [
			"corrections.json.gz",
		]);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
});

test("assembles measure evidence for available releases and reconciliation periods", () => {
	const context = {
		dataCatalog: {
			contentHash: "catalogue",
			measures: [{ id: "population" }],
		},
		areaInventory: {
			releases: [
				{ geography: "ward", id: "2021", status: "available" },
				{ geography: "ward", id: "2020", status: "unavailable" },
			],
		},
	} as unknown as Parameters<typeof buildEvidenceMeasure>[0];
	let output: unknown;
	const latest = { period: "2022" } as MeasureReconciliation;
	const result = buildEvidenceMeasure(context, "population", {
		measureQuality: (_context, id) => `quality:${id}`,
		measureCoverage: (_context, id) => `coverage:${id}`,
		measureCompatibility: (_context, id) => `compatibility:${id}`,
		reconciliation: (
			_context,
			_measure,
			selection,
			period,
			precomputed,
		) => ({
			status: 200,
			data: precomputed ?? { selection, period },
		}),
		coveragePlan: (_context, _measure, target) => ({
			status: 200,
			data: target,
		}),
		measureCapability: () => "supported",
		availableReconciliations: (_context, _measure, onReconciled) => {
			onReconciled("ward/lad", latest);
			return [
				{ crosswalk: { id: "ward/lad" }, periods: ["2021"] },
				{ path: { id: "ward/lad" }, periods: ["2021", "2022"] },
				{ path: { id: "ward/lad" }, periods: ["2022"] },
			];
		},
		write: (id, data) => {
			output = data;
			return {
				id,
				artifact: "path",
				bytes: 1,
				gzipBytes: 1,
				contentHash: "hash",
			};
		},
		compilerHash: "compiler",
		inputsHash: () => "inputs",
	});
	assert.equal(result.id, "measure-population");
	assert.deepEqual(output, {
		measure: "population",
		dataCatalogHash: "catalogue",
		compilerHash: "compiler",
		inputsHash: "inputs",
		quality: { status: 200, data: "quality:population" },
		coverage: { status: 200, data: "coverage:population" },
		compatibility: {
			status: 200,
			data: "compatibility:population",
		},
		conversionSupport: {
			status: 400,
			data: {
				type: "https://api.ukdataatlas.com/problems/invalid-query",
				title: "Invalid Query",
				status: 400,
				detail: "measure and to=geography/release are required.",
			},
		},
		coveragePlans: [
			{
				geography: "ward",
				release: "2021",
				capability: "supported",
				status: 200,
				data: { geography: "ward", boundaryRelease: "2021" },
			},
		],
		reconciliations: [
			{
				selector: "crosswalk=ward%2Flad",
				period: "2021",
				status: 200,
				data: { selection: { crosswalk: "ward/lad" }, period: "2021" },
			},
			{
				selector: "path=ward%2Flad",
				period: "2021",
				status: 200,
				data: { selection: { path: "ward/lad" }, period: "2021" },
			},
			{
				selector: "path=ward%2Flad",
				period: "2022",
				status: 200,
				data: latest,
			},
			{
				selector: "path=ward%2Flad",
				period: "2022",
				status: 200,
				data: { selection: { path: "ward/lad" }, period: "2022" },
			},
		],
	});
});

test("records an absent compatibility assessment as not found", () => {
	const context = {
		dataCatalog: {
			contentHash: "catalogue",
			measures: [{ id: "population" }],
		},
		areaInventory: { releases: [] },
	} as unknown as Parameters<typeof buildEvidenceMeasure>[0];
	let output: unknown;
	buildEvidenceMeasure(context, "population", {
		measureQuality: () => ({}),
		measureCoverage: () => ({}),
		measureCompatibility: () => undefined,
		reconciliation: () => ({ status: 200, data: {} }),
		coveragePlan: () => ({ status: 200, data: {} }),
		measureCapability: () => ({}),
		availableReconciliations: () => [],
		write: (id, data) => {
			output = data;
			return {
				id,
				artifact: "path",
				bytes: 1,
				gzipBytes: 1,
				contentHash: "hash",
			};
		},
		compilerHash: "compiler",
		inputsHash: () => "inputs",
	});
	assert.deepEqual((output as { compatibility: unknown }).compatibility, {
		status: 404,
		data: {
			type: "https://api.ukdataatlas.com/problems/not-found",
			title: "Not Found",
			status: 404,
			detail: "No published measure compatibility record matches that id.",
		},
	});
});
