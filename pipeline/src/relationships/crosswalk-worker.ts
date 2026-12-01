import { join } from "node:path";
import {
	createCrosswalkCompiler,
	type CrosswalkArtifact,
} from "./crosswalkCompiler.ts";
import { readGeometrySourceLookup } from "@uk-data-atlas/geometry";
import { readStoredText } from "@uk-data-atlas/artifacts";
import { sha256 } from "@uk-data-atlas/artifacts";
import { readCompiledAreaLookup } from "./crosswalkBuildInputs.ts";
import { writeCrosswalkArtifact } from "./crosswalkArtifact.ts";
import type {
	CrosswalkWork,
	CrosswalkWorkerResult,
} from "./crosswalkWorkers.ts";
import { artifactDirectory } from "@uk-data-atlas/atlas-db";

const [root, outputDirectory] = process.argv.slice(2);
if (!root || !outputDirectory || !process.send)
	throw new Error(
		"Crosswalk worker requires a build root, output directory and IPC.",
	);
process.on("disconnect", () => process.exit(1));
const send = (message: CrosswalkWorkerResult) => process.send!(message);
// A worker needs only the area releases used by its own adapters.
const { areaLookup } = readCompiledAreaLookup(artifactDirectory(root), 100_000);
const compile = createCrosswalkCompiler(
	root,
	areaLookup,
	readGeometrySourceLookup(root),
);
process.on("message", (work: CrosswalkWork) => {
	const started = performance.now();
	try {
		let pairs: CrosswalkArtifact | undefined;
		if (work.pairs) {
			pairs = JSON.parse(
				readStoredText(work.pairs.path),
			) as CrosswalkArtifact;
			const { contentHash, ...content } = pairs;
			if (
				work.adapter.method !== "population-overlap" ||
				pairs.id !== work.adapter.pairs ||
				contentHash !== work.pairs.contentHash ||
				contentHash !== sha256(JSON.stringify(content))
			)
				throw new Error(
					`${work.adapter.id}: invalid area-overlap dependency.`,
				);
		}
		const artifact = compile(work.adapter, pairs);
		writeCrosswalkArtifact(outputDirectory, artifact);
		send({
			type: "compiled",
			id: artifact.id,
			contentHash: artifact.contentHash,
			seconds: (performance.now() - started) / 1000,
		});
	} catch (error) {
		send({
			type: "failed",
			id: work.adapter.id,
			message: error instanceof Error ? error.message : String(error),
		});
	}
});
send({ type: "ready" });
