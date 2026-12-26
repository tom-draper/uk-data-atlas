/**
 * Joins the ward and LSOA properties sidecars into one file per region, so a
 * location view reads the regions it falls in rather than every area in the
 * UK, and one more file holding every region for UK views.
 *
 * Charts read every release of a geography at once: thirteen for wards, three
 * for LSOAs. Neighbouring releases mostly repeat the same codes and names, so
 * held together, a column per property, they compress to a fraction of what
 * they do apart, and take one request rather than one each. Each feature here is placed by the same local authority the
 * browser filter would test it against, so the regions a location touches
 * hold every feature the filter could keep. A feature that cannot be placed
 * goes in `unplaced`, which the browser always reads beside the regions.
 */
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Gazetteer } from "@uk-data-atlas/places";
import {
	BOUNDARY_CATALOG,
	BOUNDARY_PROPERTY_ALL,
	BOUNDARY_PROPERTY_REGION_ROOT,
	BOUNDARY_PROPERTY_REGION_TYPES,
	BOUNDARY_PROPERTY_UNPLACED,
	boundaryPropertyPartPath,
	boundaryPropertyRelease,
	encodeBoundaryProperties,
	getProp,
	REGION_CHUNK_KEYS,
	type BoundaryPropertyColumns,
	type BoundaryPropertyPart,
	type BoundaryPropertyRegionType,
	type GazetteerCore,
	type RegionChunkKey,
} from "@uk-data-atlas/datasets";
import {
	lsoaLadMappingsFile,
	parseBoundaryWardToLad,
} from "@uk-data-atlas/geography";
import { readAtlasLookup } from "../atlas/atlasLookups.ts";

type Properties = Record<string, unknown>;

const COUNTRY_BY_PREFIX: Readonly<Record<string, RegionChunkKey>> = {
	S: "Scotland",
	W: "Wales",
	N: "Northern Ireland",
};

/** The region a local authority lies in, or null when it has none. */
export const regionForLad = (
	gazetteer: Gazetteer,
	code: string,
): RegionChunkKey | null => {
	const region = gazetteer
		.ancestors(code)
		.find((entry) => entry.level === "region")?.code;
	if (region && (REGION_CHUNK_KEYS as readonly string[]).includes(region))
		return region as RegionChunkKey;
	return COUNTRY_BY_PREFIX[code[0] ?? ""] ?? null;
};

/**
 * The local authority the browser's location filter tests a feature against:
 * a ward's own parent code, else the ward lookup; an LSOA's year lookup.
 */
export const ladForFeature = (
	type: BoundaryPropertyRegionType,
	properties: Record<string, unknown>,
	relations: {
		wardToLad?: Readonly<Record<string, string>>;
		lsoaToLad?: Readonly<Record<string, string>>;
	},
): string | undefined => {
	const catalog = BOUNDARY_CATALOG[type].properties;
	const code = getProp(properties, catalog.code);
	if (type === "lsoa") return code ? relations.lsoaToLad?.[code] : undefined;
	const parent = getProp(
		properties,
		catalog.parentCode ?? BOUNDARY_CATALOG.localAuthority.properties.code,
	);
	return parent || (code ? relations.wardToLad?.[code] : undefined);
};

/**
 * The properties charts read, which for an LSOA are its code and name. The
 * extent only serves the location filter when it has no LSOA lookup, and the
 * browser then reads whole releases instead. The area is random digits that
 * barely compress, and only a dataset converted to the newest LSOAs divides
 * by it.
 */
export const servedProperties = (
	type: BoundaryPropertyRegionType,
	newestRelease: boolean,
	features: readonly Properties[],
): Properties[] => {
	if (type !== "lsoa") return [...features];
	return features.map(({ bbox: _bbox, areaSqKm, ...properties }) =>
		newestRelease ? { ...properties, areaSqKm } : properties,
	);
};

/**
 * One release's features by region, every region present even when empty so
 * the browser never has to tell a missing region from a failed fetch. The
 * order of features within each region is the order of the whole release.
 */
export const splitPropertiesByRegion = (
	features: readonly Properties[],
	placeFeature: (properties: Properties) => string | null,
): Map<RegionChunkKey | typeof BOUNDARY_PROPERTY_UNPLACED, Properties[]> => {
	const byRegion = new Map(
		[...REGION_CHUNK_KEYS, BOUNDARY_PROPERTY_UNPLACED].map((key) => [
			key,
			[] as Properties[],
		]),
	);
	for (const feature of features) {
		const region = placeFeature(feature);
		const bucket =
			(region && byRegion.get(region as RegionChunkKey)) ||
			byRegion.get(BOUNDARY_PROPERTY_UNPLACED)!;
		bucket.push(feature);
	}
	return byRegion;
};

const writeAtomically = async (path: string, contents: string) => {
	await mkdir(dirname(path), { recursive: true });
	const temporary = `${path}.${process.pid}.tmp`;
	try {
		await writeFile(temporary, contents);
		await rename(temporary, path);
	} finally {
		await rm(temporary, { force: true });
	}
};

const readLsoaToLad = (root: string, year: number) => {
	const name = lsoaLadMappingsFile(year);
	const parsed = JSON.parse(readAtlasLookup(root, name)) as {
		lsoaToLad?: Record<string, string>;
	};
	if (!parsed.lsoaToLad) throw new Error(`${name} holds no lsoaToLad lookup`);
	return parsed.lsoaToLad;
};

export type BoundaryPropertyRegionSummary = {
	path: string;
	features: number;
	unplaced: number;
};

/**
 * Write the ward and LSOA region files under `public/`, read from the
 * properties sidecars already published there. Returns, per release, how
 * many features it held and how many could not be placed.
 */
export async function writeBoundaryPropertyRegions({
	root,
	core,
}: {
	root: string;
	core: GazetteerCore;
}): Promise<BoundaryPropertyRegionSummary[]> {
	const gazetteer = new Gazetteer(core);
	const publicRoot = join(root, "public");
	// Written whole each time, so a release dropped from the catalogue leaves
	// no regions behind.
	await rm(join(publicRoot, BOUNDARY_PROPERTY_REGION_ROOT), {
		recursive: true,
		force: true,
	});
	const wardToLad = parseBoundaryWardToLad(
		JSON.parse(readAtlasLookup(root, "boundary-mappings.json")),
	);
	const summaries: BoundaryPropertyRegionSummary[] = [];
	for (const type of BOUNDARY_PROPERTY_REGION_TYPES) {
		const parts = new Map<
			BoundaryPropertyPart,
			Record<string, BoundaryPropertyColumns>
		>();
		const add = (
			part: BoundaryPropertyPart,
			release: string,
			features: readonly Properties[],
		) => {
			const releases = parts.get(part) ?? {};
			releases[release] = encodeBoundaryProperties(features);
			parts.set(part, releases);
		};
		// Years another release serves share its path, and so its features.
		const read = new Set<string>();
		const vintages = BOUNDARY_CATALOG[type].propertyVintages;
		const newestPath =
			vintages[Math.max(...Object.keys(vintages).map(Number))];
		for (const [year, path] of Object.entries(vintages)) {
			if (read.has(path)) continue;
			read.add(path);
			const release = boundaryPropertyRelease(path);
			const lsoaToLad =
				type === "lsoa" ? readLsoaToLad(root, Number(year)) : undefined;
			const file = JSON.parse(
				await readFile(join(publicRoot, path), "utf8"),
			) as { features: Properties[] };
			const features = servedProperties(
				type,
				path === newestPath,
				file.features,
			);
			const regions = splitPropertiesByRegion(features, (properties) => {
				const lad = ladForFeature(type, properties, {
					wardToLad,
					lsoaToLad,
				});
				return lad ? regionForLad(gazetteer, lad) : null;
			});
			for (const [region, held] of regions) add(region, release, held);
			add(BOUNDARY_PROPERTY_ALL, release, features);
			summaries.push({
				path,
				features: features.length,
				unplaced: regions.get(BOUNDARY_PROPERTY_UNPLACED)!.length,
			});
		}
		for (const [part, releases] of parts)
			await writeAtomically(
				join(publicRoot, boundaryPropertyPartPath(type, part)),
				JSON.stringify({ releases }),
			);
	}
	return summaries;
}
