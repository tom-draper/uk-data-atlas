import { STATISTICS_DATASETS } from "@uk-data-atlas/measures";
import type { DirectPart, SourceArtifact } from "@uk-data-atlas/datasets";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createTrackedReader } from "../../src/precompile/trackedReader.ts";
import { directDigest } from "../../src/statistics/directDigest.ts";
import type { DirectParts } from "../../src/statistics/directParts.ts";

type ManifestEntry = {
	type: string;
	inputs: SourceArtifact[];
	compiled: { sha256: string };
};

/**
 * Reads direct datasets from the publishers' files, to check what the build
 * made of them independently of the parts the `datasets` stage wrote. A
 * dataset's reader must read only the files the manifest names as its inputs.
 */
export async function readDirectSources(
	repositoryRoot: string,
	types: readonly string[],
): Promise<DirectParts> {
	const { datasets } = JSON.parse(
		readFileSync(
			join(repositoryRoot, "data/build/datasets/dataset-manifest.json"),
			"utf8",
		),
	) as { datasets: ManifestEntry[] };
	const parts = new Map<string, readonly DirectPart[]>();
	for (const type of types) {
		const config = STATISTICS_DATASETS.find((entry) => entry.type === type);
		if (!config?.direct)
			throw new Error(`${type} does not read its sources directly`);
		const entry = datasets.find((dataset) => dataset.type === type);
		if (!entry) throw new Error(`${type} is not in the dataset manifest`);
		const { reader, artifacts } = createTrackedReader();
		const read = await config.direct.read(reader);
		const inputs = new Set(entry.inputs.map(({ path }) => path));
		for (const { path } of artifacts.values())
			if (!inputs.has(path))
				throw new Error(
					`${type}: its direct reader reads ${path}, which the manifest does not list`,
				);
		if (directDigest(read).sha256 !== entry.compiled.sha256)
			throw new Error(
				`${type}: its sources changed since the datasets stage read them. Run pnpm data:build --only datasets.`,
			);
		parts.set(type, read);
	}
	return parts;
}
