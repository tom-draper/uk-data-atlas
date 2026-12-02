import { dirname, join } from "path";
import { fileURLToPath } from "url";

export const ROOT = dirname(
	dirname(dirname(dirname(fileURLToPath(import.meta.url)))),
);
// Raw inputs live in data/source/, which is restored from the pinned data release.
export const SOURCE_DATA = join(ROOT, "data/source");
// Compiled output the website and the API share. See data/build/README.md.
export const COMPILED = join(ROOT, "data/build");
export const COMPILED_DATASETS = join(COMPILED, "datasets");
export const directPartsDirectory = (datasetsDirectory: string) =>
	join(datasetsDirectory, "direct-parts");

// Each served boundary release's properties, built from the area inventory and
// the geometry store. See pipeline/src/geographies/boundaryProperties.ts.
export const BOUNDARY_PROPERTIES = join(COMPILED, "boundary-properties");
