import { join } from "path";
import {
	outputMatches as outputMatchesIn,
	loadReuseContext as loadReuseContextIn,
} from "./cache.ts";
import { out as outIn } from "./output.ts";
import { COMPILED, ROOT } from "./paths.ts";
import type { CompiledOutput } from "./types.ts";

// Browser-ready output is built where Next serves it from.
export const PUBLIC_DATA = join(ROOT, "public", "data");
export const OUT_DIR = join(PUBLIC_DATA, "datasets");

/**
 * What the last website run compiled from, so the next can reuse it. It is a
 * build record, not browser data, so it is kept out of public/. The datasets
 * it was compiled from are listed once, in data/build/datasets.
 */
export const WEBSITE_MANIFEST_NAME = "website-build-manifest";
export const WEBSITE_MANIFEST = join(COMPILED, `${WEBSITE_MANIFEST_NAME}.json`);

/** Writes the website build manifest. */
export const writeWebsiteManifest = (data: unknown) =>
	outIn(WEBSITE_MANIFEST_NAME, data, COMPILED);

/** Writes `name`.json into the browser data folder and describes the result. */
export const out = (name: string, data: unknown) => outIn(name, data, OUT_DIR);

export const outputMatches = (name: string, expected: CompiledOutput) =>
	outputMatchesIn(name, expected, OUT_DIR);

/** The reuse context from the manifest an earlier website run left. */
export const loadReuseContext = () => loadReuseContextIn(WEBSITE_MANIFEST);
