import assert from "node:assert/strict";
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import {
	crosswalkTable,
	lookupBodyHash,
	renderLookup,
	type LookupManifest,
} from "@uk-data-atlas/areas";
import { closeAllReadOnlyDatabases } from "@uk-data-atlas/atlas-db";
import { buildLookupManifest } from "../../src/atlas/buildLookupManifest";
import {
	areaTables,
	crosswalkTables,
	IdRegistries,
	writeSqliteIndex,
} from "../../src/storage/index";

const release = (id: string) => ({
	id,
	geography: "ward",
	status: "available",
	recordCount: 1,
	artifact: `areas/ward/${id}.json`,
	contentHash: `sha256:${id}`,
	codeProperty: "code",
	nameProperty: "name",
});

const crosswalk = (sourceLabels: string[], targetLabels: string[]) => ({
	schemaVersion: 1,
	id: "ward-2024-to-ward-2025",
	method: "clean-containment",
	quality: "derived",
	weighting: { status: "not-provided", reason: "Containment" },
	from: { geography: "ward", boundaryRelease: "2024" },
	to: { geography: "ward", boundaryRelease: "2025" },
	records: [
		{
			source: { code: "A", labels: sourceLabels },
			targets: [{ code: "B", labels: targetLabels }],
		},
	],
	contentHash: "sha256:crosswalk",
});

test("crosswalk lookups are hashed with the area names the API serves", (context) => {
	const root = mkdtempSync(join(tmpdir(), "lookup-manifest-"));
	context.onTestFinished(() => {
		closeAllReadOnlyDatabases();
		rmSync(root, { recursive: true, force: true });
	});
	const artifacts = join(root, "data/build/artifacts");
	mkdirSync(join(artifacts, "areas/ward"), { recursive: true });
	mkdirSync(join(artifacts, "crosswalks"), { recursive: true });
	const write = (path: string, value: unknown) =>
		writeFileSync(join(artifacts, path), JSON.stringify(value));
	write("area-inventory.json", {
		schemaVersion: 1,
		contentHash: "sha256:inventory",
		boundaryRegistryHash: "sha256:registry",
		releases: [release("2024"), release("2025")],
	});
	for (const [id, area] of [
		["2024", { code: "A", name: "Upper Bann" }],
		["2025", { code: "B", name: "Ynys Môn", aliases: ["Anglesey"] }],
	] as const)
		write(`areas/ward/${id}.json`, {
			schemaVersion: 1,
			geography: "ward",
			boundaryRelease: id,
			contentHash: `sha256:${id}`,
			areas: [area],
		});
	// The source file spells one name wrongly and leaves out another.
	const compiled = crosswalk(["Upper Barn"], ["Ynys Môn"]);
	const { records, contentHash, schemaVersion, ...summary } = compiled;
	const artifact = `crosswalks/${compiled.id}.json`;
	write(artifact, compiled);
	write("crosswalk-inventory.json", {
		schemaVersion,
		contentHash: "sha256:crosswalks",
		crosswalks: [
			{ ...summary, recordCount: records.length, artifact, contentHash },
		],
	});
	write("named-locations.json", {
		schemaVersion: 1,
		contentHash: "sha256:locations",
		locations: [],
	});
	const ids = IdRegistries.memory();
	writeSqliteIndex(
		join(root, "data/build/atlas-base.sqlite"),
		{},
		{ ...areaTables(artifacts, ids), ...crosswalkTables(artifacts, ids) },
	);

	const { outputPath } = buildLookupManifest(root);
	const manifest: LookupManifest = JSON.parse(
		readFileSync(outputPath, "utf8"),
	);
	const entry = manifest.lookups.find(({ kind }) => kind === "crosswalk")!;
	const served = crosswalkTable(
		crosswalk(["Upper Bann"], ["Ynys Môn", "Anglesey"]) as never,
		artifact,
	);
	assert.equal(entry.source.artifact, artifact);
	for (const format of ["csv", "ndjson"] as const)
		assert.equal(
			entry.formats[format].contentHash,
			lookupBodyHash(renderLookup(served, format).body),
		);
});
