import { readFile } from "fs/promises";
import { join, relative } from "path";
import {
	parseBoundaryWardToLad,
	parseParishLadMappings,
} from "@uk-data-atlas/geography";
import type { GazetteerCore } from "@uk-data-atlas/datasets";
import { loadMatchIndex } from "../gazetteer/matchIndex.ts";
import { artifactDirectory, buildLog, msSince } from "@uk-data-atlas/atlas-db";
import {
	fileSnapshots,
	fileStamp,
	sameFileSnapshots,
	snapshotFileContents,
} from "./cache.ts";
import { OUT_DIR, out, outputMatches } from "./websiteOutput.ts";
import { readAtlasLookup } from "../atlas/atlasLookups.ts";
import { BOUNDARY_PROPERTIES, ROOT } from "./paths.ts";
import type { ReuseContext } from "./types.ts";
import { readJson } from "../lib/json.ts";

/**
 * Publishes the gazetteer core the API built, and compiles the upload match
 * index from the boundary properties, or reuses both when neither changed.
 *
 * The returned promises are already running. The caller settles them together
 * with the datasets, so a failure in one is reported alongside the others.
 */
export async function compileAtlasAssets({
	canReuse,
	existingManifest,
}: ReuseContext) {
	const boundaryDirectory = join(BOUNDARY_PROPERTIES, "boundaries");
	const boundaryInputs = await fileSnapshots(boundaryDirectory);
	// One gazetteer, built by the API from the areas it serves.
	const apiGazetteer = join(
		artifactDirectory(ROOT),
		"source-data/gazetteer.core.json",
	);
	const gazetteerInputs = [
		{
			path: relative(ROOT, apiGazetteer),
			...(await fileStamp(apiGazetteer)),
		},
	];
	const cachedAtlasAssets = existingManifest.artifacts?.atlasAssets;
	const hasBoundaryContentHashes =
		cachedAtlasAssets?.inputs.every(
			(snapshot) => typeof snapshot.sha256 === "string",
		) ?? false;
	const startedAt = performance.now();
	const canReuseAtlasAssets =
		canReuse &&
		cachedAtlasAssets &&
		hasBoundaryContentHashes &&
		cachedAtlasAssets.gazetteerInputs !== undefined &&
		cachedAtlasAssets.gazetteerInputs.every(
			(snapshot) => typeof snapshot.sha256 === "string",
		) &&
		(await sameFileSnapshots(
			cachedAtlasAssets.gazetteerInputs,
			gazetteerInputs,
			ROOT,
		)) &&
		(await sameFileSnapshots(
			cachedAtlasAssets.inputs,
			boundaryInputs,
			boundaryDirectory,
		)) &&
		(await outputMatches(
			"gazetteer.core",
			cachedAtlasAssets.outputs.gazetteerCore,
		)) &&
		(await outputMatches(
			"gazetteer.matchindex",
			cachedAtlasAssets.outputs.matchIndex,
		));

	const gazetteerCore = canReuseAtlasAssets
		? Promise.resolve({
				data: await readJson<GazetteerCore>(
					join(OUT_DIR, "gazetteer.core.json"),
				),
				compiled: cachedAtlasAssets.outputs.gazetteerCore,
			})
		: readJson<GazetteerCore>(apiGazetteer).then(async (data) => {
				const compiled = await out("gazetteer.core", data);
				buildLog.artifact("gazetteer", "gazetteer.core.json", {
					status: "compiled",
					bytes: compiled.bytes,
					ms: msSince(startedAt),
				});
				return { data, compiled };
			});
	// Ward and parish containment come from the API's geography resolver,
	// stored by `pnpm data:build --only website-lookups`; upload matching reads
	// ward and parish parents from them, so the index is compiled in step.
	// Both files are part of the precompiler fingerprint, so a cached index
	// is only reused while they are unchanged.
	const boundaryMappings = Promise.resolve(
		readAtlasLookup(ROOT, "boundary-mappings.json"),
	).then((json) => ({ wardToLad: parseBoundaryWardToLad(JSON.parse(json)) }));
	const parishToLad = Promise.resolve(
		readAtlasLookup(ROOT, "parish-lad-mappings.json"),
	).then((json) => parseParishLadMappings(JSON.parse(json)));
	const matchIndex = canReuseAtlasAssets
		? Promise.resolve(cachedAtlasAssets.outputs.matchIndex)
		: Promise.all([boundaryMappings, parishToLad]).then(
				async ([{ wardToLad }, parishParents]) => {
					const compiled = await out(
						"gazetteer.matchindex",
						await loadMatchIndex(
							(path) =>
								readFile(
									join(BOUNDARY_PROPERTIES, path),
									"utf8",
								),
							wardToLad,
							parishParents,
						),
					);
					buildLog.artifact(
						"gazetteer",
						"gazetteer.matchindex.json",
						{
							status: "compiled",
							bytes: compiled.bytes,
							ms: msSince(startedAt),
						},
					);
					return compiled;
				},
			);
	if (canReuseAtlasAssets)
		for (const [name, output] of [
			["gazetteer.core.json", cachedAtlasAssets.outputs.gazetteerCore],
			["gazetteer.matchindex.json", cachedAtlasAssets.outputs.matchIndex],
		] as const)
			buildLog.artifact("gazetteer", name, {
				status: "cached",
				bytes: output.bytes,
				ms: msSince(startedAt),
			});
	const recordedBoundaryInputs = canReuseAtlasAssets
		? boundaryInputs.map((snapshot, index) => ({
				...snapshot,
				sha256: cachedAtlasAssets.inputs[index]!.sha256,
			}))
		: await snapshotFileContents(boundaryInputs, boundaryDirectory);
	const recordedGazetteerInputs = canReuseAtlasAssets
		? gazetteerInputs.map((snapshot, index) => ({
				...snapshot,
				sha256: cachedAtlasAssets.gazetteerInputs![index]!.sha256,
			}))
		: await snapshotFileContents(gazetteerInputs, ROOT);

	return {
		gazetteerCore,
		boundaryMappings,
		matchIndex,
		recordedBoundaryInputs,
		recordedGazetteerInputs,
	};
}
