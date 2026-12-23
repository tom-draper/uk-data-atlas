import { STATISTICS_DATASETS } from "@uk-data-atlas/measures";
import type { DirectPart } from "@uk-data-atlas/datasets";
import { readFileSync, statSync } from "node:fs";
import type { DirectParts } from "./directParts.ts";
import { join } from "node:path";
import { directPartsDirectory } from "../precompile/paths.ts";
import { sha256Hex } from "../lib/hash.ts";

type ManifestEntry = {
	type: string;
	output: string;
	direct?: true;
	compiled: { sha256: string; bytes: number };
};

/** The types whose statistics rows the `datasets` stage writes normalized. */
export const DIRECT_TYPES: readonly string[] = STATISTICS_DATASETS.filter(
	(config) => config.direct,
).map((config) => config.type);

/**
 * Open the dataset stage's normalized parts on demand. Statistics reads each
 * dataset for planning and again for insertion, releasing the parts between
 * passes.
 *
 * The parts must be the ones the manifest describes, and are never read from
 * the sources instead: the stages that call this are keyed on the manifest,
 * not on the code that reads the sources.
 */
export function loadDirectPartsFor(
	repositoryRoot: string,
	types: readonly string[] = DIRECT_TYPES,
): DirectParts {
	const directory = join(repositoryRoot, "data/build/datasets");
	const manifest = JSON.parse(
		readFileSync(join(directory, "dataset-manifest.json"), "utf8"),
	) as { datasets: ManifestEntry[] };
	const entries = new Map(
		manifest.datasets.map((entry) => [entry.type, entry]),
	);
	const loaders = new Map<string, () => readonly DirectPart[]>();
	for (const type of types) {
		const entry = entries.get(type);
		if (!entry?.direct)
			throw new Error(
				`${type} has no normalized parts in the dataset manifest. Run pnpm data:build --only datasets first.`,
			);
		const path = join(
			directPartsDirectory(directory),
			`${entry.output}.json`,
		);
		const mismatch = () =>
			new Error(
				`${type}: normalized parts do not match the dataset manifest. Run pnpm data:build --only datasets.`,
			);
		// Checked for every dataset before the build starts on any of them.
		if (
			statSync(path, { throwIfNoEntry: false })?.size !==
			entry.compiled.bytes
		)
			throw mismatch();
		loaders.set(type, () => {
			const content = readFileSync(path);
			if (
				content.length !== entry.compiled.bytes ||
				sha256Hex(content) !== entry.compiled.sha256
			)
				throw mismatch();
			return JSON.parse(content.toString("utf8")) as DirectPart[];
		});
	}
	return {
		has: (type) => loaders.has(type),
		get: (type) => loaders.get(type)?.(),
	};
}
