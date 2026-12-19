import { unpackText } from "@uk-data-atlas/atlas-db";
import { type DatabaseSync, type SQLOutputValue } from "node:sqlite";
import { sha256 } from "@uk-data-atlas/artifacts";
import { addAreaVersion } from "./atlasAreas.ts";
import type { IdRegistries } from "../ids/idRegistries.ts";
import { chooseDistanceFallbacks } from "./postcodeDistanceFallbacks.ts";
import {
	POSTCODE_AREA_LAYOUT,
	POSTCODE_AREA_LAYOUT_KEY,
	postcodeAreaColumns,
	preparePostcodeAreaDistrictReader,
	postcodeDistrictWhere,
	postcodeFields,
} from "@uk-data-atlas/places/postcodes";
import {
	isProjectedLookupPointInBounds,
	NONE,
	parseLookupCoordinate,
	SEVERAL,
	toWgs84Point,
	type PostcodeAreasArtifact,
	type PostcodeAreasShard,
} from "@uk-data-atlas/geography";
import type { PostcodeIndexArtifact } from "@uk-data-atlas/geography";

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** A release's distance: its own column, else the first earlier one set. */
function distanceExpression(
	columns: Array<{ distance: string }>,
	fallbacks: Array<number | null>,
	position: number,
) {
	const names: string[] = [];
	for (
		let at: number | null = position;
		at !== null;
		at = fallbacks[at] ?? null
	)
		names.push(`p.${quote(columns[at]!.distance)}`);
	return names.length > 1 ? `COALESCE(${names.join(", ")})` : names[0]!;
}

/**
 * A release's version of an area, by code. The file has no planner statistics
 * yet, so a plain join starts from the release's versions and tests every one
 * of them against the code. CROSS JOIN fixes the order: the code index
 * first, then the one version.
 */
export const FIND_RELEASE_AREA_VERSION =
	"SELECT v.id FROM area a CROSS JOIN area_version v ON v.area_id = a.id WHERE v.release_id = ? AND a.code = ?";

export function writePostcodeAreas(
	database: DatabaseSync,
	build: DatabaseSync,
	artifact: PostcodeAreasArtifact,
	readShard: (path: string) => string,
	registries: IdRegistries,
	distanceFallbacks?: Array<number | null>,
) {
	const columns = postcodeAreaColumns(artifact);
	const index: PostcodeIndexArtifact = JSON.parse(
		unpackText(
			build
				.prepare(
					"SELECT payload FROM payload WHERE id = 'postcode-index'",
				)
				.get()!.payload,
		)!,
	);
	if (
		artifact.shards.length !== index.shards.length ||
		new Set(artifact.shards.map((entry) => entry.district)).size !==
			index.shards.length
	)
		throw new Error(
			"Postcode area shard inventory does not match postcodes",
		);
	if (index.contentHash !== artifact.postcodeIndex)
		throw new Error("Postcode area index does not match postcodes");
	const fallbacks =
		distanceFallbacks ??
		chooseDistanceFallbacks(
			columns.map((column) => column.key),
			artifact,
			readShard,
		);
	database.exec(`DROP VIEW IF EXISTS postcode_decoded;
		DROP VIEW IF EXISTS postcode_area_match_decoded;
		DROP TABLE IF EXISTS postcode_area_columns;
		DROP TABLE IF EXISTS postcode_area_codes;
		DROP TABLE IF EXISTS postcode_area_match;
		DROP TABLE IF EXISTS postcode_area_release;
		DROP TABLE IF EXISTS postcode_area_set;
		CREATE TABLE postcode_area_release (position INTEGER PRIMARY KEY, geography TEXT NOT NULL, boundary_release TEXT NOT NULL, area_column TEXT NOT NULL UNIQUE, distance_column TEXT NOT NULL UNIQUE, distance_fallback INTEGER REFERENCES postcode_area_release(position)) STRICT;
		CREATE TABLE postcode_area_match (district TEXT NOT NULL, release_position INTEGER NOT NULL REFERENCES postcode_area_release(position), postcode_position INTEGER NOT NULL, position INTEGER NOT NULL, area_id INTEGER NOT NULL REFERENCES area_version(id), containment TEXT NOT NULL, distance_cm INTEGER NOT NULL, PRIMARY KEY(district, release_position, postcode_position, position)) STRICT, WITHOUT ROWID;
		CREATE TABLE postcode_area_set (id INTEGER PRIMARY KEY${columns.map((c) => `, ${quote(c.area)} INTEGER REFERENCES area_version(id)`).join("")}) STRICT;
		CREATE TABLE postcode (postcode TEXT PRIMARY KEY, easting INTEGER, northing INTEGER, latitude_microdegrees INTEGER, longitude_microdegrees INTEGER, quality TEXT NOT NULL, country TEXT NOT NULL, introduced INTEGER NOT NULL, terminated INTEGER NOT NULL, large_user TEXT NOT NULL, area_set_id INTEGER NOT NULL REFERENCES postcode_area_set(id)${columns.map((c, i) => `, ${quote(c.distance)} INTEGER${fallbacks[i] === null ? " NOT NULL" : ""}`).join("")}) STRICT, WITHOUT ROWID;`);
	database.exec(
		"CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID",
	);
	database
		.prepare("INSERT OR REPLACE INTO meta VALUES (?, ?)")
		.run(POSTCODE_AREA_LAYOUT_KEY, POSTCODE_AREA_LAYOUT);
	const addRelease = database.prepare(
		"INSERT INTO postcode_area_release VALUES (?, ?, ?, ?, ?, ?)",
	);
	const findRelease = database.prepare(
		"SELECT id FROM area_release WHERE geography = ? AND release = ?",
	);
	const findArea = database.prepare(FIND_RELEASE_AREA_VERSION);
	const addArea = addAreaVersion(database, registries);
	const ids = columns.map((column, position) => {
		addRelease.run(
			position,
			column.geography,
			column.boundaryRelease,
			column.area,
			column.distance,
			fallbacks[position]!,
		);
		const release = findRelease.get(
			column.geography,
			column.boundaryRelease,
		);
		if (!release)
			throw new Error(`Missing postcode area release ${column.key}`);
		return {
			release: Number(release.id),
			codes: new Map<string, number>(),
		};
	});
	build.exec(`DROP TABLE IF EXISTS postcode_area_shard_hash;
		CREATE TABLE postcode_area_shard_hash (district TEXT PRIMARY KEY, sha256 TEXT NOT NULL, coordinates_sha256 TEXT NOT NULL) STRICT, WITHOUT ROWID`);
	const addShardHash = build.prepare(
		"INSERT INTO postcode_area_shard_hash VALUES (?, ?, ?)",
	);
	const addMatch = database.prepare(
		"INSERT INTO postcode_area_match VALUES (?, ?, ?, ?, ?, ?, ?)",
	);
	const marks = (count: number) =>
		Array.from({ length: count }, () => "?").join(",");
	const addSet = database.prepare(
		`INSERT INTO postcode_area_set VALUES (${marks(columns.length + 1)})`,
	);
	const fieldCount = postcodeFields.length + 3 + columns.length;
	const rowMarks = `(${marks(fieldCount)})`;
	const addPostcode = database.prepare(
		`INSERT INTO postcode VALUES ${rowMarks}`,
	);
	const batchRows = Math.min(64, Math.floor(32_766 / fieldCount));
	const addPostcodes = database.prepare(
		`INSERT INTO postcode VALUES ${Array<string>(batchRows).fill(rowMarks).join(",")}`,
	);
	const setParameter = postcodeFields.length + 2;
	const postcodeParameters = new Array<SQLOutputValue>(
		batchRows * fieldCount,
	);
	// Each distinct combination of areas is stored once, numbered in
	// first-seen postcode order. A map is cheaper than a unique index
	// over every area column, which SQLite would not enforce for nulls.
	const setIds = new Map<string, number>();
	// Read the attached index directly and write the published table once.
	const readPostcodes = database.prepare(
		`SELECT ${postcodeFields.join(",")} FROM postcode_component.postcode WHERE ${postcodeDistrictWhere} ORDER BY postcode`,
	);
	readPostcodes.setReturnArrays(true);
	let readDistrict:
		ReturnType<typeof preparePostcodeAreaDistrictReader> | undefined;
	for (const entry of artifact.shards) {
		const text = readShard(entry.path);
		if (sha256(text) !== entry.contentHash)
			throw new Error(`Invalid postcode area shard ${entry.path}`);
		const shard: PostcodeAreasShard = JSON.parse(text);
		const postcodeEntry = index.shards.find(
			(e) => e.district === entry.district,
		);
		if (
			shard.schemaVersion !== 1 ||
			shard.district !== entry.district ||
			shard.postcodeShard !== postcodeEntry?.contentHash
		)
			throw new Error(`Invalid postcode area district ${entry.district}`);
		const rows = readPostcodes.all(
			entry.district,
			`${entry.district}\x7f`,
			entry.district.length + 3,
		) as unknown as SQLOutputValue[][];
		if (
			rows.length !== postcodeEntry.postcodes ||
			Object.keys(shard.releases).length !== columns.length
		)
			throw new Error(`Invalid postcode area columns ${entry.path}`);
		const coordinateValues: Array<number | null> = [];
		const releaseValues = columns.map((column) => {
			const value = shard.releases[column.key];
			if (
				!value ||
				value.area.length !== rows.length ||
				value.distanceCm.length !== rows.length
			)
				throw new Error(`Invalid postcode area column ${column.key}`);
			return value;
		});
		const fallbackDistances = fallbacks.map((position) =>
			position === null ? null : releaseValues[position]!.distanceCm,
		);
		const localIds = releaseValues.map((value, releasePosition) => {
			const cache = ids[releasePosition]!;
			return value.codes.map((code) => {
				let id = cache.codes.get(code);
				if (id === undefined) {
					let area = findArea.get(cache.release, code);
					if (!area) {
						addArea(cache.release, code, "", null);
						area = findArea.get(cache.release, code)!;
					}
					id = Number(area.id);
					cache.codes.set(code, id);
				}
				return id;
			});
		});
		// The component compiler writes the same canonical form as the SQLite
		// reader. Track the codes and matches actually written so older or
		// noncanonical shards can still use the database's reconstruction.
		const usedCodes = localIds.map((codes) => new Uint8Array(codes.length));
		const matchPositions = new Uint32Array(columns.length);
		let canonical = true;
		const areas = new Array<number | null>(columns.length);
		let lastSetId: number | undefined;
		let parameter = 0;
		for (let position = 0; position < rows.length; position++) {
			const row = rows[position]!;
			const easting = row[1] as number | null;
			const northing = row[2] as number | null;
			let sameSet = lastSetId !== undefined;
			for (
				let releasePosition = 0;
				releasePosition < releaseValues.length;
				releasePosition++
			) {
				const value = releaseValues[releasePosition]!;
				const area = value.area[position]!;
				const codes = localIds[releasePosition]!;
				if (
					area !== NONE &&
					area !== SEVERAL &&
					codes[area] === undefined
				)
					throw new Error(
						`Invalid postcode area reference ${entry.path}`,
					);
				const used = usedCodes[releasePosition]!;
				if (area >= 0) used[area] = 1;
				const areaId = area >= 0 ? codes[area]! : null;
				sameSet &&= areas[releasePosition] === areaId;
				areas[releasePosition] = areaId;
				const distance = value.distanceCm[position]!;
				canonical &&=
					Number.isInteger(area) && Number.isSafeInteger(distance);
				const fallback = fallbackDistances[releasePosition]!;
				// Null where an earlier release holds the same distance.
				postcodeParameters[
					parameter + setParameter + 1 + releasePosition
				] =
					distance !== 0 &&
					fallback !== null &&
					distance === fallback[position]
						? null
						: distance;
				if (area === SEVERAL) {
					const matches = value.several?.[position];
					if (!matches?.length)
						throw new Error(
							`Missing postcode area matches ${entry.path}`,
						);
					matchPositions[releasePosition]!++;
					for (const [at, match] of matches.entries()) {
						const [code, containment, distance] = match;
						used[code] = 1;
						canonical &&=
							match.length === 3 &&
							Number.isInteger(code) &&
							typeof containment === "string" &&
							Number.isSafeInteger(distance);
						addMatch.run(
							entry.district,
							releasePosition,
							position,
							at,
							codes[code]!,
							containment,
							distance,
						);
					}
				}
			}
			if (!sameSet) {
				const key = areas.join(",");
				lastSetId = setIds.get(key);
				if (lastSetId === undefined) {
					lastSetId = setIds.size + 1;
					setIds.set(key, lastSetId);
					addSet.run(lastSetId, ...areas);
				}
			}
			let latitude: number | null = null;
			let longitude: number | null = null;
			if (easting !== null && northing !== null) {
				let position: number[] | undefined;
				// The postcode index stores whole metres. Keep the lookup
				// parser's validation for older or noncanonical inputs.
				if (Number.isInteger(easting) && Number.isInteger(northing)) {
					const grid: [number, number] = [easting, northing];
					if (isProjectedLookupPointInBounds("EPSG:27700", grid))
						position = toWgs84Point(grid, "EPSG:27700").position;
				} else {
					const point = parseLookupCoordinate("EPSG:27700", {
						easting: String(easting),
						northing: String(northing),
					});
					if (point) position = [point.lng, point.lat];
				}
				if (!position)
					throw new Error(
						`Invalid postcode grid reference in ${entry.path}`,
					);
				latitude = Math.round(position[1]! * 1e6);
				longitude = Math.round(position[0]! * 1e6);
			}
			coordinateValues.push(latitude, longitude);
			postcodeParameters[parameter] = row[0]!;
			postcodeParameters[parameter + 1] = easting;
			postcodeParameters[parameter + 2] = northing;
			postcodeParameters[parameter + 3] = latitude;
			postcodeParameters[parameter + 4] = longitude;
			for (let field = 3; field < postcodeFields.length; field++)
				postcodeParameters[parameter + field + 2] = row[field]!;
			postcodeParameters[parameter + setParameter] = lastSetId!;
			parameter += fieldCount;
			if (parameter === postcodeParameters.length) {
				addPostcodes.run(...postcodeParameters);
				parameter = 0;
			}
		}
		for (let at = 0; at < parameter; at += fieldCount)
			addPostcode.run(...postcodeParameters.slice(at, at + fieldCount));
		let derived: string;
		if (
			canonical &&
			releaseValues.every(
				(value, i) =>
					value.codes.every(
						(code, at) =>
							typeof code === "string" &&
							usedCodes[i]![at] === 1 &&
							(at === 0 || value.codes[at - 1]! < code),
					) &&
					Object.keys(value.several ?? {}).length ===
						matchPositions[i],
			)
		) {
			const releases = Object.fromEntries(
				columns.map(({ key }, i) => {
					const { codes, area, distanceCm, several } =
						releaseValues[i]!;
					return [
						key,
						{
							codes,
							area,
							distanceCm,
							...(matchPositions[i] ? { several } : {}),
						},
					];
				}),
			);
			derived = `${JSON.stringify({
				schemaVersion: 1,
				district: entry.district,
				postcodeShard: postcodeEntry.contentHash,
				releases,
			})}\n`;
		} else {
			readDistrict ??= preparePostcodeAreaDistrictReader(
				database,
				artifact,
				"postcode",
			);
			derived = readDistrict(entry.district, postcodeEntry.contentHash);
		}
		addShardHash.run(
			entry.district,
			sha256(derived),
			sha256(JSON.stringify(coordinateValues)),
		);
	}
	// Each code is a scalar subquery rather than a join: two joins per
	// release column pass SQLite's 64-table join limit once 31 are held.
	database.exec(`CREATE VIEW postcode_decoded AS SELECT ${postcodeFields.map((field) => `p.${field}`).join(", ")}, p.latitude_microdegrees / 1000000.0 AS latitude, p.longitude_microdegrees / 1000000.0 AS longitude${columns.map((c, i) => `, s.${quote(c.area)}, ${distanceExpression(columns, fallbacks, i)} AS ${quote(c.distance)}`).join("")}${columns.map((c) => `, (SELECT a.code FROM area_version v JOIN area a ON a.id = v.area_id WHERE v.id = s.${quote(c.area)}) AS ${quote(c.area.replace(/_area_id$/, "_code"))}`).join("")} FROM postcode p JOIN postcode_area_set s ON s.id = p.area_set_id;
		CREATE VIEW postcode_area_match_decoded AS SELECT m.*, r.geography, r.boundary_release, a.code, v.name FROM postcode_area_match m JOIN postcode_area_release r ON r.position = m.release_position JOIN area_version v ON v.id = m.area_id JOIN area a ON a.id = v.area_id;`);
}
