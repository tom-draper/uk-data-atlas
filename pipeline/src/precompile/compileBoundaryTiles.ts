/**
 * Give every website release its PMTiles: the archive the map-resource stage
 * built from the geometry store, hard-linked, so the map draws the same shapes
 * the API's downloads hold.
 */
import { parseScriptArgs } from "../lib/args.ts";
import { randomUUID } from "node:crypto";
import { link, mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { MAX_ZOOM, MIN_ZOOM } from "@uk-data-atlas/geometry/tiles";
import {
	assertCompleteBoundaryResources,
	parseBoundaryResources,
	websiteBoundaryReleases,
	type BoundaryResource,
	type BoundaryResources,
} from "@uk-data-atlas/areas";
import {
	artifactDirectory,
	buildLog,
	elapsedSince,
	formatCount,
} from "@uk-data-atlas/atlas-db";
import {
	compiledGeometryFile,
	readGeometrySourceLookup,
	readGeometryStoreCodes,
} from "@uk-data-atlas/geometry";
import type { MapResourceDescriptor } from "@uk-data-atlas/geometry/tiles";
import { readJson } from "../lib/json.ts";
import {
	BOUNDARY_PROPERTIES_DIRECTORY,
	servedReleases,
} from "../geographies/boundaryProperties.ts";

const ROOT = join(import.meta.dirname, "../../..");
// The sidecars, built from the area inventory and geometry store.
const PROPERTIES = join(ROOT, BOUNDARY_PROPERTIES_DIRECTORY);
export const TILES_FILENAME = "boundaries.pmtiles";
export const TILES_MANIFEST = "boundaries/tiles.json";

/** Write through a temporary file so a reader never sees half of it. */
async function writeAtomically(path: string, contents: string) {
	await mkdir(dirname(path), { recursive: true });
	const temporary = `${path}.${randomUUID()}.tmp`;
	try {
		await writeFile(temporary, contents);
		await rename(temporary, path);
	} finally {
		await rm(temporary, { force: true });
	}
}

/** Replace `target` with a hard link to `source`, never leaving it missing. */
async function linkAtomically(source: string, target: string) {
	const temporary = `${target}.${randomUUID()}.tmp`;
	try {
		await link(source, temporary);
		await rename(temporary, target);
	} finally {
		await rm(temporary, { force: true });
	}
}

/** Each release's map resource archive, relative to `data/build`, by release key. */
async function mapResourceArchives() {
	const manifest: { resources: MapResourceDescriptor[] } = await readJson(
		join(artifactDirectory(ROOT), "map-resources.json"),
	);
	return new Map(
		manifest.resources.map((resource) => [
			resource.id,
			resource.tiles.artifact,
		]),
	);
}

/**
 * The codes a map resource draws: the release's stored areas that have a name,
 * as `compileMapResource` selects them. Feature IDs number these codes in
 * sorted order, so the same set means the same IDs as the properties sidecar.
 */
async function mapResourceCodes(
	label: string,
	out: string,
	inventory: ReadonlyMap<string, string>,
	sources: ReturnType<typeof readGeometrySourceLookup>,
) {
	const [geography, boundaryRelease] = label.split("/") as [string, string];
	const artifact = inventory.get(label);
	if (!artifact) throw new Error(`${label}: not in the area inventory.`);
	const { areas }: { areas: Array<{ code: string }> } = await readJson(
		join(out, artifact),
	);
	const names = new Set(areas.map(({ code }) => code));
	const source = sources.get(label);
	const codes =
		source &&
		readGeometryStoreCodes(
			join(
				out,
				"geometry-store",
				compiledGeometryFile(geography, boundaryRelease),
			),
			source,
		);
	if (!codes)
		throw new Error(`${label}: compiled geometry is missing or stale.`);
	// Every stored code has a shape, so only the names narrow the set.
	return codes.filter((code) => names.size === 0 || names.has(code));
}

export async function compileBoundaryTiles(): Promise<BoundaryResources> {
	const startedAt = performance.now();
	const flag = parseScriptArgs({ only: { type: "string" } }).values.only;
	const only = typeof flag === "string" ? flag : undefined;
	const manifestPath = join(ROOT, "data/build", TILES_MANIFEST);
	const manifest: BoundaryResources = only
		? parseBoundaryResources(await readJson(manifestPath))
		: {
				schemaVersion: 2,
				minZoom: MIN_ZOOM,
				maxZoom: MAX_ZOOM,
				releases: {},
			};
	const codeKeys = new Map(
		servedReleases().map(({ type, release }) => [
			`${type}/${release.id}`,
			release.codeKey,
		]),
	);
	const releases = websiteBoundaryReleases().filter(
		({ key }) => !only || key === only,
	);
	if (releases.length === 0)
		throw new Error(`Unknown boundary release: ${only}`);
	const archives = await mapResourceArchives();
	const shared = new Map<string, string>();
	for (const { key: label, asset } of releases) {
		const archive = archives.get(label);
		if (archive === undefined)
			throw new Error(
				`${label}: the map-resource stage built no tiles for it. Rebuild map-resource, or see artifacts/map-resources.json for why it was left out.`,
			);
		const path = join(ROOT, "data/build", archive);
		manifest.releases[label] = {
			method: "shared-arcs",
			href: asset.replace(/\.topojson$/, ".pmtiles"),
			bytes: (await stat(path)).size,
		} satisfies BoundaryResource;
		shared.set(label, path);
	}
	assertCompleteBoundaryResources(manifest);
	// Check every archive before publishing any of them.
	const out = artifactDirectory(ROOT);
	const {
		releases: inventoryReleases,
	}: {
		releases: Array<{ geography: string; id: string; artifact: string }>;
	} = await readJson(join(out, "area-inventory.json"));
	const inventory = new Map<string, string>();
	for (const release of inventoryReleases) {
		const label = `${release.geography}/${release.id}`;
		if (!inventory.has(label)) inventory.set(label, release.artifact);
	}
	const sources = readGeometrySourceLookup(ROOT);
	for (const { key: label, asset } of releases) {
		const codeKey = codeKeys.get(label);
		if (!codeKey)
			throw new Error(`${label}: the catalogue does not serve it.`);
		const properties: { features: Record<string, unknown>[] } =
			await readJson(
				join(
					PROPERTIES,
					dirname(asset.replace(/^\/data\//, "")),
					"properties.json",
				),
			);
		const propertyCodes = properties.features
			.map((feature) => feature[codeKey])
			.sort();
		const tileCodes = (
			await mapResourceCodes(label, out, inventory, sources)
		).sort();
		if (JSON.stringify(propertyCodes) !== JSON.stringify(tileCodes))
			throw new Error(
				`${label}: the map resource at ${shared.get(label)} draws different areas from the properties sidecar.`,
			);
	}
	for (const { key: label, asset } of releases) {
		const relativeDirectory = dirname(asset.replace(/^\/data\//, ""));
		const directory = join(ROOT, "data/build", relativeDirectory);
		await mkdir(directory, { recursive: true });
		await linkAtomically(
			join(PROPERTIES, relativeDirectory, "properties.json"),
			join(directory, "properties.json"),
		);
		await linkAtomically(
			shared.get(label)!,
			join(directory, TILES_FILENAME),
		);
		// Left by the polygon compiler this stage once ran.
		await rm(join(directory, "resource.json"), { force: true });
		buildLog.artifact("tiles", label, {
			status: "linked map resource",
			bytes: manifest.releases[label]!.bytes,
		});
	}
	await writeAtomically(
		manifestPath,
		JSON.stringify(manifest, null, "\t") + "\n",
	);
	buildLog.info(
		`Linked ${formatCount(Object.keys(manifest.releases).length)} boundary map resources in ${elapsedSince(startedAt)}`,
	);
	return manifest;
}
