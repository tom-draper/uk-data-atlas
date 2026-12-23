import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import {
	withFingerprints,
	writeDatasetManifest,
} from "../../src/precompile/datasetManifest.ts";

const entry = (fingerprint: string, sha256 = "data") => ({
	type: "sample",
	output: "sample",
	compiled: { sha256, bytes: 4 },
	fingerprint,
});

function fixture() {
	const directory = mkdtempSync(join(tmpdir(), "dataset-manifest-"));
	onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
	const manifest = () =>
		readFileSync(join(directory, "dataset-manifest.json"), "utf8");
	const read = () =>
		withFingerprints(
			JSON.parse(manifest()).datasets as ReturnType<typeof entry>[],
			directory,
		);
	return { directory, manifest, read };
}

test("a new compiler leaves the manifest as it was when the data is the same", async () => {
	const { directory, manifest, read } = fixture();
	await writeDatasetManifest([entry("v1")], directory);
	const before = manifest();
	expect(before).not.toContain("fingerprint");
	expect(read()).toEqual([entry("v1")]);
	await writeDatasetManifest([entry("v2")], directory);
	expect(manifest()).toBe(before);
	expect(read()).toEqual([entry("v2")]);
});

test("a fingerprint is not given to an output it was not recorded for", async () => {
	const { directory } = fixture();
	await writeDatasetManifest([entry("v1")], directory);
	const { fingerprint: _, ...other } = entry("", "other data");
	expect(withFingerprints([other], directory)[0]).not.toHaveProperty(
		"fingerprint",
		"v1",
	);
	writeFileSync(join(directory, "dataset-fingerprints.json"), "{");
	expect(withFingerprints([other], directory)).toEqual([other]);
});
