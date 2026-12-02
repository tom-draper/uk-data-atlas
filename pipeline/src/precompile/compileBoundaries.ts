/**
 * Simplifies the two releases the shared-arc tiler cannot draw, writing their
 * TopoJSON into data/build/website-boundaries for `boundary-tiles` to draw
 * as polygons (see `COMPILED_POLYGON_RELEASES`). Every other release is drawn
 * from the geometry store, and every release's properties sidecar is built by
 * `boundary-properties`, so nothing else reads a TopoJSON asset.
 *
 * Run `node --import tsx scripts/compile-boundaries.mts --force` after
 * changing the compression values below.
 */
import { sha256Hex } from "../lib/hash.ts";
import { readFile, stat } from "fs/promises";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { feature } from "topojson-client";
import { topology } from "topojson-server";
import { presimplify, simplify } from "topojson-simplify";

import {
	buildLog,
	elapsedSince,
	formatBytes,
	formatCount,
	msSince,
} from "@uk-data-atlas/atlas-db";

import { releaseSources } from "../geographies/boundaryReleaseSources.ts";
import {
	correctedSource,
	type SourceCorrection,
} from "../geographies/correctBoundarySource.ts";
import {
	shouldCompile,
	writeAtomically,
} from "../geographies/boundaryBuildFiles.ts";
import { COMPILED_POLYGON_RELEASES } from "../geographies/polygonReleases.ts";
export {
	PROPERTIES_FILENAME,
	releaseSources,
} from "../geographies/boundaryReleaseSources.ts";
export type { SubstitutionSource } from "../geographies/boundaryReleaseSources.ts";
export { correctedSource } from "../geographies/correctBoundarySource.ts";
export type { SourceCorrection } from "../geographies/correctBoundarySource.ts";

const ROOT = dirname(dirname(dirname(dirname(fileURLToPath(import.meta.url)))));

// Increase quantization for more positional precision. Increase the minimum
// triangle area for a smaller, less detailed asset.
const QUANTIZATION = 100_000;
const MINIMUM_PLANAR_TRIANGLE_AREA = 0.0000001;

const simplifySource = async (
	raw: string,
	objectName: string,
	keep: ReadonlySet<string>,
	correction: SourceCorrection,
) => {
	const normalised = await correctedSource(raw, correction);
	const cleaned = {
		...normalised,
		features: normalised.features.map((feature) => ({
			...feature,
			properties: Object.fromEntries(
				Object.entries(feature.properties ?? {}).filter(([key]) =>
					keep.has(key),
				),
			),
		})),
	};
	const simplified = simplify(
		presimplify(
			topology({
				[objectName]: cleaned,
			}) as ReturnType<typeof presimplify>,
		),
		MINIMUM_PLANAR_TRIANGLE_AREA,
	);
	const simplifiedFeatures = feature(
		simplified,
		simplified.objects[objectName]!,
	);
	return topology({ [objectName]: simplifiedFeatures }, QUANTIZATION);
};

/** Compiles the TopoJSON of each release drawn as polygons. */
export async function compileBoundaryAssets(
	outputDirectory = join(ROOT, "data/build/website-boundaries"),
): Promise<void> {
	const startedAt = performance.now();
	const sources = releaseSources(outputDirectory).filter(
		({ label }) => label in COMPILED_POLYGON_RELEASES,
	);
	const missing = Object.keys(COMPILED_POLYGON_RELEASES).filter(
		(label) => !sources.some((source) => source.label === label),
	);
	if (missing.length > 0)
		throw new Error(`No served release for ${missing.join(", ")}`);
	for (const {
		label,
		objectName,
		codeKey,
		offsets,
		substitutions,
		reversedOffsets,
		inputs,
		keep,
		sourcePath,
		outputPath,
	} of sources) {
		const boundaryStartedAt = performance.now();
		if (sourcePath === null)
			throw new Error(`${label}: meta.json lists no GeoJSON source.`);
		if (!(await shouldCompile([sourcePath, ...inputs], outputPath))) {
			buildLog.artifact("boundary", label, {
				status: "cached",
				bytes: (await stat(outputPath)).size,
				ms: msSince(boundaryStartedAt),
			});
			continue;
		}
		const raw = await readFile(sourcePath, "utf8");
		const output = JSON.stringify(
			await simplifySource(raw, objectName, keep, {
				label,
				codeKey,
				offsets,
				substitutions,
				reversedOffsets,
			}),
		);
		await writeAtomically(outputPath, output);
		buildLog.artifact("boundary", label, {
			status: "compiled",
			bytes: Buffer.byteLength(output, "utf8"),
			ms: msSince(boundaryStartedAt),
		});
		buildLog.detail(
			`Boundary ${label}: ${formatBytes(Buffer.byteLength(raw, "utf8"))} source, hash ${sha256Hex(output).slice(0, 12)}`,
		);
	}
	buildLog.info(
		`Compiled ${formatCount(sources.length)} boundary assets in ${elapsedSince(startedAt)}`,
	);
}
