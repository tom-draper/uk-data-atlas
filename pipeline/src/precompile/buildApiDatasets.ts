import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadGazetteerCore } from "@uk-data-atlas/datasets";
import { artifactDirectory, buildLog } from "@uk-data-atlas/atlas-db";

/** Build gazetteer core from the shared boundaries and raw lookups. */
export async function buildDatasets(repositoryRoot: string) {
	const directory = join(artifactDirectory(repositoryRoot), "source-data");
	const boundaries = join(repositoryRoot, "data/build/website-boundaries");
	const source = join(repositoryRoot, "data/source");
	await mkdir(directory, { recursive: true });
	const core = await loadGazetteerCore(
		(path) =>
			readFile(
				join(
					path.startsWith("boundaries/") ? boundaries : source,
					path,
				),
				"utf8",
			),
		buildLog,
	);
	const path = join(directory, "gazetteer.core.json");
	await writeFile(`${path}.tmp`, JSON.stringify(core));
	await rename(`${path}.tmp`, path);
	return { directory };
}
