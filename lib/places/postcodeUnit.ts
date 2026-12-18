/**
 * A single postcode for its /places page, read from the compiled database
 * when the page is first rendered, as there are some 1.7 million postcodes:
 * its directory row, the areas its centroid falls in, and its nearest
 * neighbours in the same district.
 */

import { join } from "node:path";
import { postcodeGridLngLat } from "@uk-data-atlas/geography";
import { openReadOnlyDatabase } from "@uk-data-atlas/atlas-db";
import { readAtlasPayload } from "@uk-data-atlas/catalogue/node";
import { requirePostcodeAreaLayout } from "@uk-data-atlas/places/postcodes";
import {
	DEPRIVATION_INDICES,
	POSTCODE_GEOGRAPHIES,
	postcodeReleases,
	type DeprivationIndex,
	type PostcodeGeography,
} from "@/lib/places/postcodes";

const UNIT = /^[A-Z]{1,2}[0-9][0-9A-Z]?[0-9][A-Z]{2}$/;

/** "SW1A1DW" as "SW1A 1DW". */
export const displayPostcode = (compact: string) =>
	`${compact.slice(0, -3)} ${compact.slice(-3)}`;

/** A postcode as typed, "sw1a 1dw", as the directory keys it, or undefined. */
export function compactUnit(input: string) {
	const compact = input.replace(/\s+/g, "").toUpperCase();
	return UNIT.test(compact) ? compact : undefined;
}

/** A postcode's page, "SW1A 1DW" at /places/postcodes/SW1A/1DW. */
export function postcodeHref(postcode: string) {
	const compact = postcode.replace(/\s+/g, "");
	return `/places/postcodes/${compact.slice(0, -3)}/${compact.slice(-3)}`;
}

export type DistrictRow = {
	postcode: string;
	easting: number | null;
	northing: number | null;
	quality: string;
	country: string;
	introduced: number;
	terminated: number;
	largeUser: string;
};

export type PostcodeUnit = {
	/** As written, "SW1A 1DW". */
	postcode: string;
	district: string;
	/** As written, "SW1A 1". */
	sector: string;
	/** Month introduced, as YYYYMM. */
	introduced: number;
	/** Month terminated, as YYYYMM, or 0 while live. */
	terminated: number;
	/** Serves a single large user, such as a business. */
	largeUser: boolean;
	/** The directory's positional quality indicator. */
	quality: string;
	/** The directory's country letter, E, W, S, L or M. */
	country: string;
	grid?: [easting: number, northing: number];
	/** WGS 84 longitude and latitude. */
	lngLat?: [lng: number, lat: number];
	/** The code of each area its centroid falls in. */
	areas: Partial<Record<PostcodeGeography, string>>;
	/**
	 * The neighbourhood its centroid falls in, by deprivation index. An
	 * index's neighbourhood release can cover a nation the index does not,
	 * so a reader keeps only those the index ranks.
	 */
	neighbourhoods: Partial<Record<DeprivationIndex, string>>;
	/** The nearest live postcodes in its district, nearest first. */
	nearby: string[];
};

const NEARBY = 10;

/**
 * The postcode at `at` in its district's rows, with the code of the area it
 * is placed in for each release, keyed as `geography/boundaryRelease`.
 */
export function readPostcodeUnit(
	district: string,
	rows: readonly DistrictRow[],
	at: number,
	areaCode: (release: string) => string | undefined,
	releases: ReturnType<typeof postcodeReleases>,
): PostcodeUnit {
	const row = rows[at]!;
	const grid =
		row.easting === null || row.northing === null
			? undefined
			: ([row.easting, row.northing] as [number, number]);
	const areas: PostcodeUnit["areas"] = {};
	for (const geography of POSTCODE_GEOGRAPHIES) {
		const code = areaCode(releases.areas[geography]);
		if (code) areas[geography] = code;
	}
	const neighbourhoods: PostcodeUnit["neighbourhoods"] = {};
	for (const index of DEPRIVATION_INDICES) {
		const code = areaCode(releases.deprivation[index]);
		if (code) neighbourhoods[index] = code;
	}
	const nearby = grid
		? rows
				.flatMap((other, position) =>
					position !== at &&
					other.terminated === 0 &&
					other.easting !== null &&
					other.northing !== null
						? [
								[
									other.postcode,
									(other.easting - grid[0]) ** 2 +
										(other.northing - grid[1]) ** 2,
								] as const,
							]
						: [],
				)
				.sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
				.slice(0, NEARBY)
				.map(([postcode]) => displayPostcode(postcode))
		: [];
	const postcode = displayPostcode(row.postcode);
	return {
		postcode,
		district,
		sector: postcode.slice(0, -2),
		introduced: row.introduced,
		terminated: row.terminated,
		largeUser: row.largeUser === "1",
		quality: row.quality,
		country: row.country,
		...(grid
			? {
					grid,
					lngLat: postcodeGridLngLat(grid),
				}
			: {}),
		areas,
		neighbourhoods,
		nearby,
	};
}

/** What was read from one generation of the database, dropped when it is replaced. */
let read:
	| {
			path: string;
			generation: number;
			releases?: ReturnType<typeof postcodeReleases>;
			layoutChecked: boolean;
	  }
	| undefined;

const databasePath = () =>
	join(/* turbopackIgnore: true */ process.cwd(), "data/build/atlas.sqlite");

// A district's postcodes, in the order its area placements are numbered.
const DISTRICT_ROWS =
	"SELECT postcode, easting, northing, quality, country, introduced, terminated, large_user AS largeUser FROM postcode WHERE postcode >= ? AND postcode < ? AND length(postcode) = ? ORDER BY postcode";
const districtRange = (district: string) =>
	[district, `${district}\x7f`, district.length + 3] as const;

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** The postcode, or undefined where the directory has no such postcode. */
export function lookupPostcodeUnit(compact: string): PostcodeUnit | undefined {
	const district = compact.slice(0, -3);
	const database = openReadOnlyDatabase(databasePath());
	try {
		if (
			read?.path !== database.path ||
			read.generation !== database.generation
		)
			read = {
				path: database.path,
				generation: database.generation,
				layoutChecked: false,
			};
		const state = read;
		state.releases ??= postcodeReleases(
			JSON.parse(readAtlasPayload(process.cwd(), "postcode-areas"))
				.releases,
		);
		if (!state.layoutChecked) {
			requirePostcodeAreaLayout(database);
			state.layoutChecked = true;
		}
		const rows = database
			.prepare(DISTRICT_ROWS)
			.all(...districtRange(district))
			.map((row): DistrictRow => ({
				postcode: String(row.postcode),
				easting: row.easting === null ? null : Number(row.easting),
				northing: row.northing === null ? null : Number(row.northing),
				quality: String(row.quality),
				country: String(row.country),
				introduced: Number(row.introduced),
				terminated: Number(row.terminated),
				largeUser: String(row.largeUser),
			}));
		const at = rows.findIndex((row) => row.postcode === compact);
		if (at === -1) return undefined;
		const columns = new Map(
			database
				.prepare(
					"SELECT position, geography, boundary_release, area_column FROM postcode_area_release",
				)
				.all()
				.map((row) => [
					`${row.geography}/${row.boundary_release}`,
					{
						position: Number(row.position),
						column: String(row.area_column),
					},
				]),
		);
		// The area it is placed in, or the first it touches where it lies
		// on an edge between several.
		const areaCode = (release: string) => {
			const found = columns.get(release);
			if (!found) return undefined;
			const placed = database
				.prepare(
					`SELECT a.code FROM postcode p JOIN postcode_area_set s ON s.id = p.area_set_id JOIN area_version v ON v.id = s.${quote(found.column)} JOIN area a ON a.id = v.area_id WHERE p.postcode = ?`,
				)
				.get(compact);
			const edge = placed
				? undefined
				: database
						.prepare(
							"SELECT a.code FROM postcode_area_match m JOIN area_version v ON v.id = m.area_id JOIN area a ON a.id = v.area_id WHERE m.district = ? AND m.release_position = ? AND m.postcode_position = ? ORDER BY m.position LIMIT 1",
						)
						.get(district, found.position, at);
			const code = (placed ?? edge)?.code;
			return code === undefined ? undefined : String(code);
		};
		return readPostcodeUnit(district, rows, at, areaCode, state.releases);
	} finally {
		database.release();
	}
}

/** A sector's live postcodes, as written, in the directory's order. */
export function sectorPostcodes(sector: string) {
	const [district, digit] = sector.split(" ");
	const database = openReadOnlyDatabase(databasePath());
	try {
		return database
			.prepare(
				"SELECT postcode FROM postcode WHERE postcode >= ? AND postcode < ? AND length(postcode) = ? AND terminated = 0 ORDER BY postcode",
			)
			.all(...districtRange(district!))
			.map((row) => String(row.postcode))
			.filter((postcode) => postcode[district!.length] === digit)
			.map(displayPostcode);
	} finally {
		database.release();
	}
}
