import { simplifyGeometry } from "@uk-data-atlas/geometry/tiles";
import { newestBoundaryRelease } from "@uk-data-atlas/geography";
import { readdirSync } from "node:fs";
import { readBaseDatasetInput } from "../catalog/baseDatasetInput.ts";
import { BOUNDARY_PROPERTIES_DIRECTORY } from "../geographies/boundaryProperties.ts";
import { join } from "node:path";
import { readPlaceResolver } from "./placeResolver.ts";
import { hasPlacePage, placeReleasesOf } from "./placeReleases.ts";
import { areasByPosition } from "./areasByPosition.ts";
import { nearestAreas } from "./nearestAreas.ts";
import { boundsOf } from "./placeProfileGeometry.ts";
import {
	contemporary,
	namedRef,
	ref,
	type Relationship,
} from "./placeProfileRefs.ts";
import {
	buildAreaTimeline,
	addNamedPlaceEvents,
} from "./placeProfileTimeline.ts";
import { buildNamedPlaceProfiles } from "./namedPlaceProfiles.ts";
import {
	readDatasetCoverage,
	readPopulations,
} from "./placeProfileDatasets.ts";
import {
	PLACE_GEOGRAPHIES,
	encodeOutline,
	placeShard,
	releaseCovers,
	releaseYear,
	type AreaGroup,
	type AreaProfile,
	type AreaRef,
	type NamedRef,
	type PlaceGeography,
	type PlaceIndex,
	type TimelineEvent,
} from "@uk-data-atlas/catalogue/place-profile";
import {
	artifactDirectory,
	buildLog,
	formatCount,
} from "@uk-data-atlas/atlas-db";
import { readJsonSync } from "../lib/json.ts";

/**
 * The crosswalks the profiles read are about 320 MB parsed, and the default
 * 64 MB cache parsed 96 of the 166 a second time. The lookup's per-release
 * index already keeps every crosswalk it has read alive, so holding them all
 * costs no more memory.
 */
const CROSSWALK_CACHE_BYTES = 512 * 1024 * 1024;

export function buildPlaceProfiles(ROOT: string) {
	const readDataset = (output: string) => readBaseDatasetInput(ROOT, output);
	const BOUNDARIES = join(ROOT, BOUNDARY_PROPERTIES_DIRECTORY, "boundaries");

	/**
	 * Children listed by name rather than counted, up to this many. Parishes and
	 * built-up areas are always listed, as a council's page is the way into
	 * theirs.
	 */
	const LISTED_CHILDREN = 120;
	const ALWAYS_LISTED = new Set(["parish", "builtUpArea"]);
	/** The closest towns and villages listed for each. */
	const NEARBY = 8;
	/**
	 * Each geography's boundary folder, the prefix of its code field, and the
	 * generalisation tier its outline is drawn at.
	 */
	const GEOGRAPHY_SOURCES: Record<
		PlaceGeography,
		{ folder: string; codeField: string; tier: "high" | "medium" | "low" }
	> = {
		ward: { folder: "ward", codeField: "WD", tier: "medium" },
		localAuthority: {
			folder: "local-authority",
			codeField: "LAD",
			tier: "medium",
		},
		constituency: {
			folder: "constituency",
			codeField: "PCON",
			tier: "medium",
		},
		parish: { folder: "parish", codeField: "PARNCP", tier: "medium" },
		majorTownAndCity: {
			folder: "major-town-and-city",
			codeField: "TCITY",
			tier: "medium",
		},
		policeForceArea: {
			folder: "police-force-area",
			codeField: "PFA",
			tier: "medium",
		},
		// A village is often under a kilometre across, too small for "medium".
		builtUpArea: {
			folder: "built-up-area",
			codeField: "BUA",
			tier: "high",
		},
	};
	const resolver = readPlaceResolver(
		ROOT,
		join(ROOT, "data/build/atlas-base.sqlite"),
		CROSSWALK_CACHE_BYTES,
	);

	type Identity = {
		geography: string;
		boundaryRelease: string;
		code: string;
	};

	/** The area's outline as multipolygon coordinates, generalised to a tier. */
	function polygonsOf(
		identity: Identity,
		tier: "high" | "medium" | "low",
	): number[][][][] | undefined {
		const resolved = resolver.areaGeometry(identity);
		if (!resolved) return undefined;
		const simplified =
			simplifyGeometry(resolved.geometry, tier) ??
			simplifyGeometry(resolved.geometry, "high");
		const geometry = simplified?.geometry ?? resolved.geometry;
		if (geometry.type === "Polygon")
			return [geometry.coordinates as number[][][]];
		if (geometry.type === "MultiPolygon")
			return geometry.coordinates as number[][][][];
		return undefined;
	}

	/**
	 * The newest of some releases of a geography, judged on their registry
	 * records. Every release is a candidate, deprecated or not, as before.
	 */
	const newestOf = (geography: string, ids: Iterable<string>) =>
		newestBoundaryRelease(
			[...ids].map(
				(id) => resolver.boundaryRelease(geography, id) ?? { id },
			),
			{ includeDeprecated: true },
		)?.id;

	/** The newest release of a geography. */
	const newestRelease = (geography: string) =>
		newestOf(
			geography,
			placeReleasesOf(
				resolver.areaReleases() as {
					geography: string;
					boundaryRelease: string;
				}[],
				geography,
			),
		)!;

	/** Every area of a geography's newest release, with its shape. */
	function* shapesOf(geography: string, tier: "high" | "medium") {
		const boundaryRelease = newestRelease(geography);
		for (const code of resolver.areaCodes(geography, boundaryRelease) ??
			[]) {
			if (!hasPlacePage(geography, code)) continue;
			const identity = { geography, boundaryRelease, code };
			const polygons = polygonsOf(identity, tier);
			if (!polygons) continue;
			yield {
				ref: {
					geography,
					release: boundaryRelease,
					code,
					name: resolver.area(identity)!.name as string,
				},
				polygons,
			};
		}
	}

	const builtUpAreaRelease = newestRelease("builtUpArea");
	/**
	 * What no crosswalk places: the current wards in each major town and city,
	 * which are drawn from built-up areas and so cut across wards, the current
	 * councils in each police force area, which nest whole, and the built-up
	 * areas in each current council, constituency, ward and parish, as their
	 * own lookup is to the councils of 2022. The shapes are dropped once
	 * everything is placed, as the profiles need the memory.
	 */
	const { placedByPosition, nearby } = (() => {
		const builtUpAreas = [...shapesOf("builtUpArea", "high")];
		const placed = [
			{
				container: "majorTownAndCity",
				member: "ward",
				...areasByPosition(
					shapesOf("majorTownAndCity", "high"),
					shapesOf("ward", "medium"),
					"centre",
				),
			},
			{
				container: "policeForceArea",
				member: "localAuthority",
				...areasByPosition(
					shapesOf("policeForceArea", "high"),
					shapesOf("localAuthority", "high"),
					"most",
				),
			},
			...["localAuthority", "constituency", "ward", "parish"].map(
				(container) => ({
					container,
					member: "builtUpArea",
					...areasByPosition(
						shapesOf(container, "high"),
						builtUpAreas,
						"most",
					),
				}),
			),
		].map((kind) => ({
			...kind,
			containerRelease: newestRelease(kind.container),
			memberRelease: newestRelease(kind.member),
		}));
		return {
			placedByPosition: placed,
			nearby: nearestAreas(builtUpAreas, NEARBY),
		};
	})();

	// Each release's published area for every code, from the atlas's own
	// boundary properties, to tell when an area's boundary was redrawn.
	function readAreas(geography: PlaceGeography) {
		const areas = new Map<string, Map<string, number>>();
		const { folder, codeField } = GEOGRAPHY_SOURCES[geography];
		for (const release of readdirSync(join(BOUNDARIES, folder))) {
			const path = join(BOUNDARIES, folder, release, "properties.json");
			const { features } = readJsonSync(path) as {
				features: Record<string, unknown>[];
			};
			const byCode = new Map<string, number>();
			for (const feature of features) {
				const code = Object.entries(feature).find(([key]) =>
					new RegExp(`^${codeField}\\d{2}CD$`, "i").test(key),
				)?.[1];
				if (
					typeof code === "string" &&
					typeof feature.areaSqKm === "number"
				)
					byCode.set(code, feature.areaSqKm);
			}
			areas.set(release, byCode);
		}
		return areas;
	}

	const datasetsFor = readDatasetCoverage(readDataset);
	const populations = readPopulations(readDataset);

	// The atlas's maps pages: one per council, and one per curated named place.
	const mapsSlugByCode = new Map<string, string>();
	const mapsSlugByName = new Map<string, string>();
	const core = readJsonSync(
		join(artifactDirectory(ROOT), "source-data", "gazetteer.core.json"),
	) as {
		byCode: Record<string, { name: string; level: string }>;
		namedLocations: Record<string, unknown>;
	};
	const slugify = (name: string) =>
		name
			.toLowerCase()
			.replace(/&/g, " and ")
			.replace(/['’.]/g, "")
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "");
	for (const name of Object.keys(core.namedLocations))
		mapsSlugByName.set(name, slugify(name));
	for (const [code, area] of Object.entries(core.byCode))
		if (area.level === "localAuthority")
			mapsSlugByCode.set(code, slugify(area.name));

	/** The newest release of each geography among some relationships. */
	function newestPerGeography(relationships: Relationship[]) {
		const releases = new Map<string, Set<string>>();
		for (const { counterpart } of relationships) {
			const ids = releases.get(counterpart.geography) ?? new Set();
			ids.add(counterpart.boundaryRelease);
			releases.set(counterpart.geography, ids);
		}
		const newest = new Map(
			[...releases].map(([geography, ids]) => [
				geography,
				newestOf(geography, ids),
			]),
		);
		return relationships.filter(
			({ counterpart }) =>
				newest.get(counterpart.geography) ===
				counterpart.boundaryRelease,
		);
	}

	function group(
		relationships: Relationship[],
		listed: boolean,
	): AreaGroup[] {
		const groups = new Map<string, Relationship[]>();
		const seen = new Set<string>();
		for (const relationship of newestPerGeography(relationships)) {
			const key = relationship.counterpart.geography;
			// Two crosswalks can link the same pair of areas.
			if (seen.has(`${key}/${relationship.counterpart.code}`)) continue;
			seen.add(`${key}/${relationship.counterpart.code}`);
			groups.set(key, [...(groups.get(key) ?? []), relationship]);
		}
		return [...groups].map(([geography, members]) => ({
			geography,
			release: members[0]!.counterpart.boundaryRelease,
			count: members.length,
			...(listed &&
			(members.length <= LISTED_CHILDREN || ALWAYS_LISTED.has(geography))
				? {
						areas: members
							.map(ref)
							.sort((a, b) => a.name.localeCompare(b.name)),
					}
				: {}),
		}));
	}

	/** The groups placed by position, then the crosswalks' of other kinds. */
	const merged = (placed: AreaGroup[], linked: AreaGroup[]) => [
		...placed,
		...linked.filter(
			({ geography }) =>
				!placed.some((group) => group.geography === geography),
		),
	];

	/** The contemporary counterpart, or failing that the nearest in time. */
	function nearest(
		relationships: Relationship[],
		release: string,
	): AreaRef | undefined {
		const year = releaseYear(release);
		return (
			contemporary(relationships, release) ??
			relationships
				.map(ref)
				.sort(
					(a, b) =>
						Math.abs(releaseYear(a.release) - year) -
						Math.abs(releaseYear(b.release) - year),
				)[0]
		);
	}

	function areaProfile(
		geography: PlaceGeography,
		code: string,
		geographyReleases: string[],
		areas: Map<string, Map<string, number>>,
	): AreaProfile | undefined {
		const covering = geographyReleases.filter((release) =>
			releaseCovers(release, code),
		);
		const releases = geographyReleases.filter((release) =>
			resolver.area({ geography, boundaryRelease: release, code }),
		);
		if (releases.length === 0) return undefined;
		const first = releases[0]!;
		const last = releases.at(-1)!;
		const identity = (boundaryRelease: string) => ({
			geography,
			boundaryRelease,
			code,
		});
		const nameIn = (release: string) =>
			resolver.area(identity(release))!.name as string;
		const relationshipsIn = (release: string) =>
			resolver.areaRelationshipSummary(identity(release))
				.relationships as Relationship[];
		// Built-up areas are placed by position instead, and only those with a
		// page are listed.
		const lastRelationships = relationshipsIn(last).filter(
			({ counterpart }) =>
				geography !== "builtUpArea" &&
				(counterpart.geography !== "builtUpArea" ||
					(counterpart.boundaryRelease === builtUpAreaRelease &&
						hasPlacePage("builtUpArea", counterpart.code))),
		);

		const current = last === covering.at(-1);
		// The first release after it was last published, when it has ended.
		const ending = current
			? undefined
			: covering[covering.indexOf(last) + 1]!;
		const { timeline, previousCouncil } = buildAreaTimeline({
			geography,
			code,
			releases,
			covering,
			areas,
			nameIn,
			relationshipsIn,
			lastRelationships,
			current,
			ending,
		});

		// What it sits within: as the newest release holding it places it, or
		// for an area that has ended, as releases nearest its end place it.
		const within = lastRelationships.filter(
			({ relation, counterpart }) =>
				relation === "within" && counterpart.geography !== geography,
		);
		const parents = current
			? // Crosswalks that agree name the same parent more than once.
				[
					...new Map(
						newestPerGeography(within)
							.map(ref)
							.map((parent) => [
								`${parent.geography}/${parent.release}/${parent.code}`,
								parent,
							]),
					).values(),
				]
			: [
					...new Set(
						within.map(({ counterpart }) => counterpart.geography),
					),
				]
					.map((parent) =>
						parent === "localAuthority" && previousCouncil
							? previousCouncil
							: nearest(
									within.filter(
										({ counterpart }) =>
											counterpart.geography === parent,
									),
									last,
								),
					)
					.filter(
						(parent): parent is AreaRef => parent !== undefined,
					);
		const placedMembers: AreaGroup[] = [];
		const placedParts: AreaGroup[] = [];
		const listed = (areas: AreaRef[] = []): AreaGroup[] =>
			areas.length > 0
				? [
						{
							geography: areas[0]!.geography,
							release: areas[0]!.release,
							count: areas.length,
							areas,
						},
					]
				: [];
		for (const placed of placedByPosition) {
			if (geography === placed.member && last === placed.memberRelease) {
				const container = placed.containerOf.get(code);
				if (container) parents.push(container);
				placedParts.push(...listed(placed.partlyIn.get(code)));
			}
			if (
				geography === placed.container &&
				last === placed.containerRelease
			) {
				placedMembers.push(...listed(placed.membersOf.get(code)));
				placedParts.push(...listed(placed.partsOf.get(code)));
			}
		}
		const namedPlaces: NamedRef[] | undefined =
			geography === "localAuthority"
				? resolver.namedLocationsForArea(identity(last)).map(namedRef)
				: undefined;

		if (geography === "localAuthority")
			addNamedPlaceEvents(
				timeline,
				resolver.namedLocations(),
				code,
				first,
				ending,
			);

		const neighbours = (() => {
			try {
				const answer = resolver.areaNeighbours(identity(last)) as {
					neighbours: {
						code: string;
						sharedBorderM: number;
						area: { name: string };
					}[];
				};
				return answer.neighbours
					.map((neighbour) => ({
						code: neighbour.code,
						name: neighbour.area.name,
						sharedBorderM: Math.round(neighbour.sharedBorderM),
					}))
					.filter(
						(neighbour) =>
							neighbour.sharedBorderM > 0 &&
							hasPlacePage(geography, neighbour.code),
					)
					.sort((a, b) => b.sharedBorderM - a.sharedBorderM);
			} catch {
				return [];
			}
		})();

		const polygons = polygonsOf(
			identity(last),
			GEOGRAPHY_SOURCES[geography].tier,
		);
		const dateOf = (event: TimelineEvent) =>
			"date" in event ? event.date : `${event.release.slice(0, 7)}-01`;
		return {
			type: "area",
			code,
			name: nameIn(last),
			geography,
			releases: releases.map((release) =>
				geographyReleases.indexOf(release),
			),
			current,
			...(areas.get(last)?.get(code) !== undefined
				? { areaKm2: areas.get(last)!.get(code)! }
				: {}),
			...(populations.has(code)
				? { population: populations.get(code)! }
				: {}),
			bbox: polygons ? boundsOf([polygons]) : [0, 0, 0, 0],
			...(polygons ? { outline: encodeOutline(polygons) } : {}),
			parents,
			...(namedPlaces ? { namedPlaces } : {}),
			children: merged(
				placedMembers,
				group(
					lastRelationships.filter(
						({ relation }) => relation === "contains",
					),
					true,
				),
			),
			overlaps: merged(
				placedParts,
				group(
					lastRelationships.filter(
						({ relation, counterpart }) =>
							relation === "overlaps" &&
							counterpart.geography !== geography &&
							(PLACE_GEOGRAPHIES as readonly string[]).includes(
								counterpart.geography,
							),
					),
					true,
				),
			),
			neighbours,
			...(nearby.has(code) ? { nearby: nearby.get(code) } : {}),
			timeline: timeline
				.map((event, order) => ({ event, order }))
				.sort(
					(a, b) =>
						dateOf(b.event).localeCompare(dateOf(a.event)) ||
						b.order - a.order,
				)
				.map(({ event }) => event),
			datasets: datasetsFor(code),
			...(mapsSlugByCode.has(code)
				? { mapsSlug: mapsSlugByCode.get(code) }
				: {}),
		};
	}

	const outputs = new Map<string, string>();
	const index: Pick<PlaceIndex, "areas" | "named" | "releases"> = {
		areas: [],
		named: [],
		releases: Object.fromEntries(
			PLACE_GEOGRAPHIES.map((geography) => [geography, []]),
		) as unknown as PlaceIndex["releases"],
	};
	const councilNames = new Map<string, string>();

	for (const geography of PLACE_GEOGRAPHIES) {
		const releases = placeReleasesOf(
			resolver.areaReleases() as {
				geography: string;
				boundaryRelease: string;
			}[],
			geography,
		);
		index.releases[geography] = releases;
		const codes = new Set<string>();
		for (const release of releases)
			for (const code of resolver.areaCodes(geography, release) ?? [])
				if (hasPlacePage(geography, code)) codes.add(code);
		const areas = readAreas(geography);
		const shards = new Map<string, Record<string, AreaProfile>>();
		let done = 0;
		for (const code of [...codes].sort()) {
			const profile = areaProfile(geography, code, releases, areas);
			if (++done % 2000 === 0)
				buildLog.detail(
					`Built ${geography} profiles: ${formatCount(done)} of ${formatCount(codes.size)}`,
				);
			if (!profile) continue;
			const shard = shards.get(placeShard(code)) ?? {};
			shards.set(placeShard(code), shard);
			shard[code] = profile;
			if (geography === "localAuthority")
				councilNames.set(code, profile.name);
			index.areas.push([
				code,
				profile.name,
				geography,
				profile.parents.find(
					(parent) => parent.geography === "localAuthority",
				)?.name ?? null,
				releaseYear(releases[profile.releases[0]!]!),
				profile.current
					? null
					: releaseYear(releases[profile.releases.at(-1)!]!),
			]);
		}
		for (const [shard, profiles] of shards) {
			const name = `areas/${shard}.json`;
			if (outputs.has(name))
				Object.assign(profiles, JSON.parse(outputs.get(name)!));
			outputs.set(name, JSON.stringify(profiles));
		}
		buildLog.info(
			`Built ${geography} profiles for ${formatCount(codes.size)} codes in ${formatCount(releases.length)} releases`,
		);
	}

	buildNamedPlaceProfiles({
		resolver,
		newestCouncilRelease: newestRelease("localAuthority"),
		councilNames,
		polygonsOf,
		mapsSlugByName,
		outputs,
		index,
	});

	return { outputs, index };
}
