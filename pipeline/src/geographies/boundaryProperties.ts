/**
 * The properties sidecar served beside each website boundary release, built
 * from the same sources as the API: names from the area inventory, area and
 * extent from the geometry store. The map draws the API's tiles, so a value
 * read off the sidecar describes the shape that is drawn.
 *
 * Every chart aggregates over its own vintage, but none of them read a
 * coordinate: `filterFeatures` and the reducers key off the code properties
 * alone, and a hover is a dataset lookup. The only geometric values the
 * website needs are area, for population density, and extent, for fitting the
 * map to an area, so they are derived here and served without the shapes.
 *
 * Properties keep the publisher's column names (`WD22CD`, `WD22NM`, ...),
 * which is what the catalogue's property keys read.
 */
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import {
	BOUNDARY_CATALOG,
	boundaryReadsFeatureExtent,
	propertiesAsset,
	type BoundaryType,
} from "@uk-data-atlas/datasets";
import {
	artifactDirectory,
	buildLog,
	formatCount,
} from "@uk-data-atlas/atlas-db";
import {
	compiledGeometryFile,
	readGeoJsonProperties,
	readGeometrySourceLookup,
	readGeometryStore,
} from "@uk-data-atlas/geometry";
import { geometryAreaM2 } from "@uk-data-atlas/geometry/tiles";
import {
	geometryBounds,
	unpackGeometry,
	type GeoJsonGeometry,
} from "@uk-data-atlas/geography";
import { readJson } from "../lib/json.ts";
import { sourceGeoJsonPath } from "./boundarySourcePaths.ts";

export const BOUNDARY_PROPERTIES_DIRECTORY = "data/build/boundary-properties";

/** One record per area, in the order the area inventory lists them. */
export type BoundaryPropertiesFile = {
	release: string;
	features: Record<string, unknown>[];
};

type InventoryArtifact = {
	codeProperty: string;
	nameProperty: string;
	areas: Array<{ code: string; name: string }>;
};

const round = (value: number, places: number) => {
	const factor = 10 ** places;
	return Math.round(value * factor) / factor;
};

// Significant figures rather than decimal places, so the relative error is the
// same for a City of London ward and a Highland one.
const toPrecision = (value: number, figures: number) =>
	value === 0 ? 0 : Number(value.toPrecision(figures));

// withCDN appends a version query outside development.
export const servedPath = (asset: string) =>
	asset.split("?")[0]!.replace(/^\/data\//, "");

/** Where a release's sidecar is written, mirroring its served path. */
export const boundaryPropertiesPath = (root: string, asset: string) =>
	join(
		root,
		BOUNDARY_PROPERTIES_DIRECTORY,
		propertiesAsset(servedPath(asset)),
	);

/** The folder holding a release's metadata and the publisher's files. */
const sourceDirectory = (root: string, asset: string) =>
	dirname(join(root, "data/source", servedPath(asset)));

/** Every catalogue release the website serves, with its sidecar path. */
export const servedReleases = () =>
	(
		Object.entries(BOUNDARY_CATALOG) as Array<
			[BoundaryType, (typeof BOUNDARY_CATALOG)[BoundaryType]]
		>
	).flatMap(([type, entry]) =>
		entry.releases.flatMap((release) =>
			release.asset ? [{ type, release, asset: release.asset }] : [],
		),
	);

/**
 * Each area's parent code, read from the publisher's file. Only a few
 * releases carry one, and the area inventory keeps codes and names alone.
 */
const parentCodes = (
	label: string,
	sourcePath: string | undefined,
	codeKey: string,
	parentKey: string,
) => {
	if (!sourcePath)
		throw new Error(`${label}: a parent code needs a GeoJSON source.`);
	const source = readGeoJsonProperties(sourcePath);
	if (source.type !== "FeatureCollection")
		throw new Error(`${label}: ${sourcePath} is not a FeatureCollection.`);
	const parents = new Map<string, string>();
	for (const properties of source.properties) {
		const record = properties as Record<string, unknown> | null;
		const code = record?.[codeKey];
		const parent = record?.[parentKey];
		if (typeof code !== "string" || typeof parent !== "string") continue;
		const existing = parents.get(code.trim());
		if (existing !== undefined && existing !== parent.trim())
			throw new Error(`${label}: ${code} has conflicting ${parentKey}.`);
		parents.set(code.trim(), parent.trim());
	}
	return parents;
};

type InventoryIndex = {
	releases: Array<{
		geography: string;
		id: string;
		status: string;
		artifact?: string;
	}>;
};

type ServedRelease = ReturnType<typeof servedReleases>[number];

/** What reading served releases' areas needs, read once per build. */
export const servedAreaSources = async (root: string) => ({
	root,
	inventory: await readJson<InventoryIndex>(
		join(artifactDirectory(root), "area-inventory.json"),
	),
	geometrySources: readGeometrySourceLookup(root),
});

export type ServedAreaSources = Awaited<ReturnType<typeof servedAreaSources>>;

/**
 * Maps over a served release's areas, in the order the area inventory lists
 * them: the name from the inventory and the geometry from the store, the two
 * the API serves. One area's geometry is unpacked at a time.
 */
export async function mapServedAreas<T>(
	sources: ServedAreaSources,
	{ type, release }: Pick<ServedRelease, "type" | "release">,
	map: (area: { code: string; name: string; geometry: GeoJsonGeometry }) => T,
): Promise<T[]> {
	const label = `${type}/${release.id}`;
	const out = artifactDirectory(sources.root);
	const identity = sources.inventory.releases.find(
		(candidate) =>
			candidate.geography === type && candidate.id === release.id,
	);
	if (!identity?.artifact)
		throw new Error(`${label}: the area inventory has no areas for it.`);
	const artifact: InventoryArtifact = await readJson(
		join(out, identity.artifact),
	);
	if (
		artifact.codeProperty !== release.codeKey ||
		artifact.nameProperty !== release.nameKey
	)
		throw new Error(
			`${label}: the catalogue reads ${release.codeKey}/${release.nameKey}, the area inventory ${artifact.codeProperty}/${artifact.nameProperty}.`,
		);
	const geometrySource = sources.geometrySources.get(label);
	const stored =
		geometrySource &&
		readGeometryStore(
			join(out, "geometry-store", compiledGeometryFile(type, release.id)),
			geometrySource,
		);
	if (!stored)
		throw new Error(`${label}: compiled geometry is missing or stale.`);
	try {
		return artifact.areas.map(({ code, name }) => {
			const packed = stored.get(code);
			if (!packed)
				throw new Error(`${label}: ${code} has no stored geometry.`);
			return map({ code, name, geometry: unpackGeometry(packed) });
		});
	} finally {
		stored.close();
	}
}

/** Writes every served release's sidecar from the inventory and geometry store. */
export async function buildBoundaryProperties(root: string) {
	const sources = await servedAreaSources(root);
	const releases = servedReleases();
	for (const { type, release, asset } of releases) {
		const label = `${type}/${release.id}`;
		const parents = release.parentCodeKey
			? parentCodes(
					label,
					sourceGeoJsonPath(sourceDirectory(root, asset)),
					release.codeKey,
					release.parentCodeKey,
				)
			: undefined;
		const extent = boundaryReadsFeatureExtent(type);
		const features = await mapServedAreas(
			sources,
			{ type, release },
			({ code, name, geometry }) => {
				const bounds = extent ? geometryBounds(geometry) : undefined;
				const parent = parents?.get(code);
				return {
					[release.codeKey]: code,
					[release.nameKey]: name,
					...(parent !== undefined && {
						[release.parentCodeKey!]: parent,
					}),
					areaSqKm: toPrecision(geometryAreaM2(geometry) / 1e6, 7),
					// Four places is a little over a metre, far below what
					// fitting a map to an area can show.
					...(bounds && {
						bbox: bounds.map((value) => round(value, 4)),
					}),
				} as Record<string, unknown>;
			},
		);
		const path = boundaryPropertiesPath(root, asset);
		await mkdir(dirname(path), { recursive: true });
		const temporary = `${path}.${randomUUID()}.tmp`;
		try {
			await writeFile(
				temporary,
				JSON.stringify({
					release: label,
					features,
				} satisfies BoundaryPropertiesFile),
			);
			await rename(temporary, path);
		} finally {
			await rm(temporary, { force: true });
		}
		buildLog.detail(`${label}: ${formatCount(features.length)} areas`);
	}
	buildLog.info(
		`Wrote ${formatCount(releases.length)} boundary properties files`,
	);
}
