// Orchestrates the gazetteer core build from the served boundary releases.
// Called from pipeline/src/stages/build-api-datasets.ts. Crosswalk shards are
// built separately (scripts/gazetteer-crosswalks.ts) since they are expensive
// and change rarely.
import { BOUNDARY_CATALOG } from "../boundaries/catalog.ts";
import { LOCATIONS } from "../locations.ts";
import { buildCore, type GazetteerArea, type LevelSource } from "./build.ts";
import { bboxOf, centroidOf, outerRings, pointInGeom } from "./geometry.ts";
import { validateCore } from "./validate.ts";
import {
	OFFICIAL_PLACES,
	PLACE_LOOKUPS,
	resolvePlaces,
	type ResolvedPlace,
} from "./places.ts";
import type { GazetteerCore } from "./types.ts";
import { sourceDir } from "../../declaration/sources.ts";

export type { GazetteerArea } from "./build.ts";

export const GAZETTEER_VERSION = 1;

/** Where the gazetteer reads its boundaries and lookups. */
export type GazetteerSources = {
	/** A catalogue boundary release's areas, by its catalogue path. */
	areas(path: string): Promise<GazetteerArea[]>;
	/** A raw file, by its path under data/source. */
	read(path: string): Promise<string>;
};

/**
 * Assign every English LAD to its ONS region using the boundary geometry,
 * rather than a hand-maintained subset of named-location members. The latter
 * omitted East Midlands entirely and left records out of the region chunks.
 */
function linkLadsToRegions(
	core: GazetteerCore,
	localAuthorities: GazetteerArea[],
	regions: GazetteerArea[],
	currentCodes: Set<string>,
): void {
	const regionForPoint = (lng: number, lat: number) =>
		regions.find(({ geometry }) => pointInGeom(lng, lat, geometry));
	const regionForGeometry = (geometry: GeoJSON.Geometry) => {
		const fromCentroid = regionForPoint(...centroidOf(geometry));
		if (fromCentroid) return fromCentroid;
		// The stored geometry carries no ONS representative point, so one is
		// unavailable here. A coastal area's vertex
		// centroid can fall in the sea (Torbay); fall back to an interior vertex.
		for (const ring of outerRings(geometry))
			for (const [lng, lat] of ring) {
				const region = regionForPoint(lng, lat);
				if (region) return region;
			}
		return undefined;
	};

	for (const { code, geometry } of localAuthorities) {
		if (!code.startsWith("E")) continue;
		const entry = core.byCode[code];
		if (!entry) continue;
		const region = regionForGeometry(geometry);
		if (region) entry.parents = [region.code];
	}

	for (const region of regions) {
		const members = Object.values(core.byCode).filter(
			(entry) =>
				entry.level === "localAuthority" &&
				currentCodes.has(entry.code) &&
				entry.parents[0] === region.code,
		);
		if (members.length === 0) continue;
		core.byCode[region.code] = {
			code: region.code,
			name: region.name,
			level: "region",
			vintage: 2025,
			areaM2: members.reduce((sum, entry) => sum + entry.areaM2, 0),
			bbox: bboxOf(region.geometry).map((n) => +n.toFixed(4)) as [
				number,
				number,
				number,
				number,
			],
			parents: [],
		};
		const nameIndex = (core.nameIndex[region.name.toLowerCase()] ??= []);
		if (!nameIndex.includes(region.code)) nameIndex.push(region.code);
	}
}

/** Each ONS place code's local authorities, from the lookups in data/. */
async function loadPlaceMembers(
	read: (path: string) => Promise<string>,
): Promise<Record<string, string[]>> {
	const members: Record<string, string[]> = {};
	for (const { lookup, file, localAuthorityKey, placeKey } of PLACE_LOOKUPS) {
		const { features } = JSON.parse(
			await read(sourceDir("lookups", `${lookup}/${file}`)),
		) as { features: { properties: Record<string, unknown> }[] };
		for (const { properties } of features) {
			const place = properties[placeKey];
			const localAuthority = properties[localAuthorityKey];
			if (typeof place === "string" && typeof localAuthority === "string")
				(members[place] ??= []).push(localAuthority);
		}
	}
	return members;
}

/** Say what the lookups changed, so a drifting curated list is visible. */
function reportPlaceChanges(
	places: Record<string, ResolvedPlace>,
	currentCodes: ReadonlySet<string>,
	report?: GazetteerReport,
) {
	for (const [name, place] of Object.entries(places)) {
		if (!place.source) continue;
		const curated = new Set(
			(LOCATIONS[name]?.lad_codes ?? []).filter((c) =>
				currentCodes.has(c),
			),
		);
		const sourced = place.lad_codes.filter((c) => currentCodes.has(c));
		const added = sourced.filter((c) => !curated.has(c));
		const removed = [...curated].filter((c) => !sourced.includes(c));
		if (added.length || removed.length)
			report?.detail(
				`Gazetteer place ${name} (from ${place.source.lookup}` +
					(added.length ? `, adds ${added.join(" ")}` : "") +
					(removed.length ? `, drops ${removed.join(" ")}` : "") +
					")",
			);
	}
}

/** Where the loader reports what it found. It prints nothing without one. */
export type GazetteerReport = {
	detail(message: string): void;
	warn(message: string): void;
};

export async function loadGazetteerCore(
	{ areas, read }: GazetteerSources,
	report?: GazetteerReport,
): Promise<GazetteerCore> {
	// Every LAD vintage with GSS codes (2011 on), oldest first, so a code any
	// shipped release uses resolves, including those LOCATIONS keeps for
	// reorganised or recoded councils (Gateshead's 2013 recode, Somerset West
	// and Taunton); current codes end up at their newest vintage as newer
	// sources overwrite. Earlier releases use old ONS codes no place names.
	const LAD_VINTAGES = Object.keys(BOUNDARY_CATALOG.localAuthority.vintages)
		.map(Number)
		.filter((vintage) => vintage >= 2011)
		.sort((a, b) => a - b);

	const ladByVintage = await Promise.all(
		LAD_VINTAGES.map((v) =>
			areas(BOUNDARY_CATALOG.localAuthority.vintages[v]),
		),
	);
	const con = await areas(BOUNDARY_CATALOG.constituency.vintages[2024]);
	const regions = await areas(BOUNDARY_CATALOG.region.vintages[2025]);

	const sources: LevelSource[] = [
		...LAD_VINTAGES.map((vintage, i) => ({
			level: "localAuthority" as const,
			vintage,
			areas: ladByVintage[i],
		})),
		{ level: "constituency", vintage: 2024, areas: con },
	];

	// Current LAD codes = union of post-reorganisation vintages (>= 2023). Region
	// area is rolled up over these only, so multi-vintage member lists don't
	// double-count areas reorganised by April 2023 (Cumbria, North Yorkshire).
	// Using a union (not a single file) is robust to gaps in any one vintage's
	// boundary file (e.g. the 2025 file is missing Barnsley/Sheffield).
	const currentCodes = new Set<string>();
	LAD_VINTAGES.forEach((v, i) => {
		if (v < 2023) return;
		for (const { code } of ladByVintage[i]) currentCodes.add(code);
	});

	const placeMembers = await loadPlaceMembers(read);
	const lookupCodes = new Set(Object.values(placeMembers).flat());
	const places = resolvePlaces(
		LOCATIONS,
		OFFICIAL_PLACES,
		placeMembers,
		lookupCodes,
	);
	reportPlaceChanges(places, lookupCodes, report);
	const core = buildCore(sources, places, GAZETTEER_VERSION);

	linkLadsToRegions(core, ladByVintage.flat(), regions, currentCodes);

	const { errors, warnings } = validateCore(core, places, currentCodes);
	if (warnings.length > 0)
		report?.warn(
			`Gazetteer has ${warnings.length} LOCATIONS codes to check, for example ${warnings[0]}`,
		);
	if (errors.length > 0) {
		throw new Error(
			`gazetteer core validation failed (${errors.length}):\n  ` +
				errors.slice(0, 10).join("\n  "),
		);
	}

	return core;
}
