import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * A JSON file `scripts/build-seo-data.mts` wrote to public/data/datasets, or
 * null where the build has not written it.
 *
 * Read when first needed rather than imported: Turbopack turns an imported
 * JSON file into a module, and these run to megabytes, so importing them
 * took `next build` past the memory of an 8 GB machine.
 */
export function readDatasetJson<T>(file: string): Promise<T | null> {
	const path = join(
		/* turbopackIgnore: true */ process.cwd(),
		"public/data/datasets",
		file,
	);
	return readFile(path, "utf8")
		.then((text) => JSON.parse(text) as T)
		.catch(() => null);
}
