import { ATLAS_BOUNDARY_VINTAGES } from "@uk-data-atlas/catalogue";
import { compileAtlasLookups } from "@uk-data-atlas/geography";
import { readAreaLookup } from "@uk-data-atlas/areas";
import { readAreaInventory } from "@uk-data-atlas/atlas-loader";
import { createRelationshipPathIndex } from "@uk-data-atlas/relationships";
import type { CrosswalkLookup } from "@uk-data-atlas/relationships";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type {
	CrosswalkArtifact,
	CrosswalkInventory,
} from "@uk-data-atlas/relationships";
import {
	readCrosswalkInventory,
	readCrosswalkLookup,
} from "@uk-data-atlas/relationships";
import { readStoredText } from "@uk-data-atlas/artifacts";
import {
	compileRelationshipPaths,
	crosswalkShape,
	type CrosswalkShape,
} from "../../pipeline/src/relationships/relationshipPaths";
import { readApprovedRelationshipPaths } from "../../pipeline/src/relationships/relationshipPathAdapters";
import { createGeographyResolver } from "@uk-data-atlas/atlas-loader";
import { route } from "../../services/api/tests/boundRoute";
import { testContext } from "../../services/api/tests/routeFixtures";
import { apiRootOf, artifactDirectory } from "@uk-data-atlas/atlas-db";

const root = resolve(import.meta.dirname, "../..");
const apiRoot = apiRootOf(root);
const before: CrosswalkInventory = JSON.parse(
	readFileSync(
		join(artifactDirectory(root), "crosswalk-inventory.json"),
		"utf8",
	),
);
const after = readCrosswalkInventory(root);
assert.ok(before.crosswalks.length > 0);
assert.equal(JSON.stringify(after), JSON.stringify(before));
const sqlite = readCrosswalkLookup(root, after);
const shapes = [
	new Map<string, CrosswalkShape>(),
	new Map<string, CrosswalkShape>(),
];
let records = 0;
let targets = 0;
let responses = 0;
// Crosswalk endpoint labels now come from area versions. Preserve every other
// source value when comparing the derived artifact and its API responses.
const withCanonicalLabels = (
	original: CrosswalkArtifact,
	canonical: CrosswalkArtifact,
) => {
	const result = structuredClone(original);
	assert.equal(result.records.length, canonical.records.length);
	for (const [index, record] of result.records.entries()) {
		const counterpart = canonical.records[index]!;
		record.source.labels = counterpart.source.labels;
		assert.equal(record.targets.length, counterpart.targets.length);
		for (const [targetIndex, target] of record.targets.entries())
			target.labels = counterpart.targets[targetIndex]!.labels;
	}
	return result;
};
for (const entry of before.crosswalks) {
	const json: CrosswalkArtifact = JSON.parse(
		readStoredText(join(artifactDirectory(root), entry.artifact)),
	);
	const loaded = sqlite.get(entry.id)!;
	const expectedArtifact = withCanonicalLabels(json, loaded);
	assert.deepEqual(loaded, expectedArtifact, entry.id);
	records += json.records.length;
	targets += json.records.reduce(
		(total, record) => total + record.targets.length,
		0,
	);
	shapes[0].set(entry.id, crosswalkShape(json));
	shapes[1].set(entry.id, crosswalkShape(loaded));
	const contexts = [expectedArtifact, loaded].map((artifact) =>
		testContext({
			geographyResolver: createGeographyResolver({
				crosswalkInventory: before,
				crosswalkLookup: new Map([[entry.id, artifact]]),
			}),
		}),
	);
	const urls = [
		`/v1/crosswalks/${entry.id}`,
		`/v1/crosswalks/${entry.id}/records`,
		`/v1/crosswalks/${entry.id}/records?source=${json.records[0]?.source.code ?? "missing"}`,
		`/v1/crosswalks/${entry.id}/records?source=missing`,
	];
	for (const url of urls) {
		const expected = route("GET", url, contexts[0]);
		assert.equal(expected.status, 200, url);
		assert.deepEqual(route("GET", url, contexts[1]), expected, url);
		responses++;
	}
}
console.log(
	`Compared ${before.crosswalks.length} artifacts and ${responses} responses.`,
);
assert.ok(records > 0 && targets > 0);
const approved = readApprovedRelationshipPaths(
	join(apiRoot, "config/relationship-paths.json"),
);
const digest = (value: unknown) =>
	createHash("sha256").update(JSON.stringify(value)).digest("hex");
assert.equal(
	digest(
		compileRelationshipPaths(after, approved, {
			shapes: shapes[1],
			maximumSteps: 24,
		}),
	),
	digest(
		compileRelationshipPaths(before, approved, {
			shapes: shapes[0],
			maximumSteps: 24,
		}),
	),
);
const paths = compileRelationshipPaths(after, approved, {
	shapes: shapes[1],
	maximumSteps: 24,
});
shapes[0].clear();
shapes[1].clear();
const jsonCache = new Map<
	string,
	{ artifact: CrosswalkArtifact; bytes: number }
>();
let cacheBytes = 0;
const readJson = (id: string) => {
	const cached = jsonCache.get(id);
	if (cached) {
		jsonCache.delete(id);
		jsonCache.set(id, cached);
		return cached.artifact;
	}
	const entry = before.crosswalks.find((entry) => entry.id === id);
	if (!entry) return undefined;
	const text = readStoredText(join(artifactDirectory(root), entry.artifact));
	const original: CrosswalkArtifact = JSON.parse(text);
	const artifact = withCanonicalLabels(original, sqlite.get(id)!);
	const bytes = Buffer.byteLength(text);
	if (bytes <= 64 * 1024 * 1024) {
		while (cacheBytes + bytes > 64 * 1024 * 1024) {
			const oldest = jsonCache.keys().next().value!;
			cacheBytes -= jsonCache.get(oldest)!.bytes;
			jsonCache.delete(oldest);
		}
		jsonCache.set(id, { artifact, bytes });
		cacheBytes += bytes;
	}
	return artifact;
};
const jsonLookup: CrosswalkLookup = {
	get: readJson,
	*values() {
		for (const entry of before.crosswalks) yield readJson(entry.id)!;
	},
	where(predicate) {
		return before.crosswalks
			.filter(predicate)
			.map((entry) => readJson(entry.id)!);
	},
};
const areaInventory = readAreaInventory(root);
function lookupSnapshot(crosswalkLookup: CrosswalkLookup) {
	const resolver = createGeographyResolver({
		areaInventory,
		areaLookup: readAreaLookup(root, areaInventory),
		crosswalkInventory: before,
		crosswalkLookup,
		relationshipPathIndex: createRelationshipPathIndex(paths),
	});
	return [...compileAtlasLookups(resolver, ATLAS_BOUNDARY_VINTAGES)].map(
		([name, text]) => [name, digest(text)],
	);
}
console.log("Comparing atlas lookup outputs.");
const beforeLookups = lookupSnapshot(jsonLookup);
assert.ok(beforeLookups.length > 0);
assert.deepEqual(lookupSnapshot(sqlite), beforeLookups);
console.log(
	`Matched ${before.crosswalks.length} crosswalks, ${records} source rows, ${targets} target rows, relationship-path output, ${beforeLookups.length} atlas lookup outputs and ${responses} API responses.`,
);
