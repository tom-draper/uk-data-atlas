import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	loadGazetteerCore,
	type GazetteerArea,
} from "@uk-data-atlas/datasets/gazetteer";
import { artifactDirectory, buildLog } from "@uk-data-atlas/atlas-db";
import { geometryAreaM2 } from "@uk-data-atlas/geometry/tiles";
import {
	mapServedAreas,
	servedAreaSources,
	servedPath,
	servedReleases,
} from "../geographies/boundaryProperties.ts";

/**
 * Build the gazetteer core from the API's areas: names from the area
 * inventory, geometry and area from the geometry store. The website copies
 * this file rather than building its own.
 */
export async function buildDatasets(repositoryRoot: string) {
	const directory = join(artifactDirectory(repositoryRoot), "source-data");
	const source = join(repositoryRoot, "data/source");
	const sources = await servedAreaSources(repositoryRoot);
	const releases = servedReleases();
	await mkdir(directory, { recursive: true });
	const core = await loadGazetteerCore(
		{
			areas: async (path) => {
				const served = releases.find(
					({ asset }) => servedPath(asset) === servedPath(path),
				);
				if (!served)
					throw new Error(
						`${path} is not a served boundary release.`,
					);
				return mapServedAreas(
					sources,
					served,
					({ code, name, geometry }): GazetteerArea => ({
						code,
						name,
						// Unpacked store geometry is always a (multi)polygon.
						geometry: geometry as GazetteerArea["geometry"],
						areaM2: geometryAreaM2(geometry),
					}),
				);
			},
			read: (path) => readFile(join(source, path), "utf8"),
		},
		buildLog,
	);
	const path = join(directory, "gazetteer.core.json");
	await writeFile(`${path}.tmp`, JSON.stringify(core));
	await rename(`${path}.tmp`, path);
	return { directory };
}
