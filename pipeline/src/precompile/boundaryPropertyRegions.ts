/**
 * Splits the ward and LSOA properties sidecars by region, so a location view
 * reads the regions it falls in rather than every area in the UK.
 *
 * A ward release is ~760 KB of JSON and the site holds thirteen of them; an
 * LSOA release is ~4 MB. The browser parses each whole file and then filters
 * it down to the location's local authorities, so nearly all of that parsing
 * is thrown away. Each feature here is placed by the same local authority the
 * browser filter would test it against, so the regions a location touches
 * hold every feature the filter could keep. A feature that cannot be placed
 * goes in `unplaced`, which the browser always reads beside the regions.
 */
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Gazetteer } from "@uk-data-atlas/places";
import {
	BOUNDARY_CATALOG,
	BOUNDARY_PROPERTY_REGION_ROOT,
	BOUNDARY_PROPERTY_REGION_TYPES,
	BOUNDARY_PROPERTY_UNPLACED,
	boundaryPropertyRegionPath,
	getProp,
	REGION_CHUNK_KEYS,
	type BoundaryPropertyRegionType,
	type GazetteerCore,
	type RegionChunkKey,
} from "@uk-data-atlas/datasets";
import {
	lsoaLadMappingsFile,
	parseBoundaryWardToLad,
} from "@uk-data-atlas/geography";
import { readAtlasLookup } from "../atlas/atlasLookups.ts";

type PropertiesFile = { features: Record<string, unknown>[] } & Record<
	string,
	unknown
>;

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
 * One file's features by region, every region present even when empty so the
 * browser never has to tell a missing region from a failed fetch. The order
 * of features within each region is the order of the whole file.
 */
export const splitPropertiesByRegion = (
	file: PropertiesFile,
	placeFeature: (properties: Record<string, unknown>) => string | null,
): Map<RegionChunkKey | typeof BOUNDARY_PROPERTY_UNPLACED, PropertiesFile> => {
	const { features, ...rest } = file;
	const keys = [...REGION_CHUNK_KEYS, BOUNDARY_PROPERTY_UNPLACED] as const;
	const byRegion = new Map(
		keys.map((key) => [key, [] as Record<string, unknown>[]]),
	);
	for (const feature of features) {
		const region = placeFeature(feature);
		const bucket =
			(region && byRegion.get(region as RegionChunkKey)) ||
			byRegion.get(BOUNDARY_PROPERTY_UNPLACED)!;
		bucket.push(feature);
	}
	return new Map(
		keys.map((key) => [key, { ...rest, features: byRegion.get(key)! }]),
	);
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
 * Write every ward and LSOA release's region files under `public/`, read from
 * the properties sidecars already published there. Returns, per release, how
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
		// Years another release serves share its path, and so its regions.
		const written = new Set<string>();
		for (const [year, path] of Object.entries(
			BOUNDARY_CATALOG[type].propertyVintages,
		)) {
			if (written.has(path)) continue;
			written.add(path);
			const lsoaToLad =
				type === "lsoa" ? readLsoaToLad(root, Number(year)) : undefined;
			const file = JSON.parse(
				await readFile(join(publicRoot, path), "utf8"),
			) as PropertiesFile;
			const regions = splitPropertiesByRegion(file, (properties) => {
				const lad = ladForFeature(type, properties, {
					wardToLad,
					lsoaToLad,
				});
				return lad ? regionForLad(gazetteer, lad) : null;
			});
			for (const [region, contents] of regions)
				await writeAtomically(
					join(publicRoot, boundaryPropertyRegionPath(path, region)),
					JSON.stringify(contents),
				);
			summaries.push({
				path,
				features: file.features.length,
				unplaced: regions.get(BOUNDARY_PROPERTY_UNPLACED)!.features
					.length,
			});
		}
	}
	return summaries;
}
