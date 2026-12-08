/**
 * Precompute each dataset's boundary scale manifests. Working out a manifest
 * builds the dataset's view on every target, up to a second or more, so the
 * map reads them from these files rather than asking the server per request.
 * Skipped while the release and the conversion code are unchanged.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import {
	mkdir,
	readFile,
	readdir,
	rename,
	rm,
	writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { buildLog, formatCount, repoPath } from "@uk-data-atlas/atlas-db";
import { DATASET_DECLARATIONS } from "@uk-data-atlas/datasets";
import {
	conversionManifests,
	convertibleDatasets,
} from "../lib/conversion/server.ts";
import { conversionManifestsDirectory } from "../lib/conversion/manifestFiles.ts";

const root = join(import.meta.dirname, "..");
const directory = conversionManifestsDirectory(root);
const stampPath = join(directory, "stamp.json");

const database = statSync(join(root, "data/build/atlas.sqlite"));
const code = createHash("sha256");
for (const file of ["lib/conversion/server.ts", "lib/conversion/types.ts"])
	code.update(readFileSync(join(root, file)));
// Declarations hold functions, which change nothing the manifests read.
code.update(JSON.stringify(DATASET_DECLARATIONS));
const stamp = JSON.stringify({
	database: `${database.size}:${database.mtimeMs}`,
	code: code.digest("hex"),
});

if ((await readFile(stampPath, "utf8").catch(() => undefined)) === stamp) {
	buildLog.info("Boundary scale manifests are up to date");
} else {
	const started = performance.now();
	await mkdir(directory, { recursive: true });
	await rm(stampPath, { force: true });
	const datasets = convertibleDatasets();
	let count = 0;
	for (const dataset of datasets) {
		const file = conversionManifests(dataset);
		if (!file) continue;
		count += Object.keys(file.manifests).length;
		const target = join(directory, `${dataset}.json`);
		const temporary = `${target}.${randomUUID()}.tmp`;
		await writeFile(temporary, JSON.stringify(file));
		await rename(temporary, target);
	}
	const kept = new Set(datasets.map((dataset) => `${dataset}.json`));
	for (const name of await readdir(directory))
		if (name !== "stamp.json" && !kept.has(name))
			await rm(join(directory, name), { force: true });
	await writeFile(stampPath, stamp);
	buildLog.info(
		`Wrote ${formatCount(count)} boundary scale manifests for ${formatCount(datasets.length)} datasets to ${repoPath(directory)} in ${((performance.now() - started) / 1000).toFixed(1)} s`,
	);
}
