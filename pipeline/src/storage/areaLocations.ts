import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sourceDir } from "@uk-data-atlas/datasets";
import type { DatabaseSync } from "node:sqlite";
import {
	fromMicrodegrees,
	microdegreesSql,
	toMicrodegrees,
} from "@uk-data-atlas/atlas-db";
import GeometryFactory from "jsts/org/locationtech/jts/geom/GeometryFactory.js";
import GeoJSONReader from "jsts/org/locationtech/jts/io/GeoJSONReader.js";
import InteriorPointArea from "jsts/org/locationtech/jts/algorithm/InteriorPointArea.js";
import {
	geometryBounds,
	pointContainment,
	unpackGeometry,
	type GeoJsonGeometry,
	type GeometryBounds,
	type PackedGeometry,
} from "@uk-data-atlas/geography";
import {
	createAreaGeometryCache,
	readGeometrySources,
} from "@uk-data-atlas/geometry";
import { SyncWorkerPool, workerCount } from "../lib/syncWorkerPool.ts";

const reader = new GeoJSONReader(new GeometryFactory());

function interiorLocation(
	geometry: GeoJsonGeometry,
	bounds = geometryBounds(geometry),
) {
	if (!bounds) return undefined;
	try {
		const point = InteriorPointArea.getInteriorPoint(reader.read(geometry));
		if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y))
			return undefined;
		const contains = pointContainment(geometry, null);
		if (contains([point.x, point.y]) !== "interior") return undefined;
		return {
			contains,
			location: {
				longitude: point.x as number,
				latitude: point.y as number,
				minLongitude: bounds[0],
				minLatitude: bounds[1],
				maxLongitude: bounds[2],
				maxLatitude: bounds[3],
			},
		};
	} catch {
		return undefined;
	}
}

/** A scanline interior point, not a population-weighted centroid. */
export function areaLocation(geometry: GeoJsonGeometry) {
	return interiorLocation(geometry)?.location;
}

/** An area's place as `area_location` stores it, in whole microdegrees. */
export type StoredAreaLocation = {
	/** Undefined when rounding moves the interior point out of the area. */
	longitude: number | undefined;
	latitude: number | undefined;
	minLongitude: number;
	minLatitude: number;
	maxLongitude: number;
	maxLatitude: number;
};

/**
 * `areaLocation` in microdegrees: the point to the nearest, and the bounds
 * rounded outward so they keep every coordinate of the geometry. Rounding
 * moves the point by at most half a microdegree, so it is checked again: a
 * point that no longer lies strictly inside is dropped, and the bounds kept
 * so a published centroid can still be used.
 */
export function storedAreaLocation(
	geometry: GeoJsonGeometry,
	bounds?: GeometryBounds,
): StoredAreaLocation | undefined {
	const found = interiorLocation(geometry, bounds);
	if (!found) return undefined;
	const { contains, location } = found;
	const longitude = toMicrodegrees(location.longitude);
	const latitude = toMicrodegrees(location.latitude);
	const inside =
		contains([fromMicrodegrees(longitude), fromMicrodegrees(latitude)]) ===
		"interior";
	return {
		longitude: inside ? longitude : undefined,
		latitude: inside ? latitude : undefined,
		minLongitude: toMicrodegrees(location.minLongitude, Math.floor),
		minLatitude: toMicrodegrees(location.minLatitude, Math.floor),
		maxLongitude: toMicrodegrees(location.maxLongitude, Math.ceil),
		maxLatitude: toMicrodegrees(location.maxLatitude, Math.ceil),
	};
}

/** Published ONS centroids for the matching 2021 England and Wales release. */
export function readPublishedCentroids(root: string) {
	const path = join(
		root,
		"data/source",
		sourceDir(
			"population-weighted-centroids",
			"oa-2021-ew-v4/oa-2021-ew-pwc.csv",
		),
	);
	const [header, ...lines] = readFileSync(path, "utf8").trim().split("\n");
	if (header !== "OA21CD,longitude,latitude")
		throw new Error(`Unexpected centroid columns in ${path}`);
	const points = new Map<string, readonly [number, number]>();
	for (const line of lines) {
		const [code, longitude, latitude] = line.split(",");
		const point = [Number(longitude), Number(latitude)] as const;
		if (
			!code ||
			!longitude ||
			!latitude ||
			!Number.isFinite(point[0]) ||
			!Number.isFinite(point[1]) ||
			points.has(code)
		)
			throw new Error(`Invalid centroid in ${path}: ${line}`);
		points.set(code, point);
	}
	return points;
}

/** One area's place, or why it has none. */
export type AreaLocationResult =
	"no-geometry" | "no-interior-point" | StoredAreaLocation;

// Same bounds as the GeoJSON path, reading each XY pair without unpacking it.
function locationBounds(geometry: PackedGeometry): GeometryBounds | undefined {
	if (geometry.kind !== "packed" || geometry.stride < 2) return undefined;
	const { positions, stride } = geometry;
	let west = Infinity;
	let south = Infinity;
	let east = -Infinity;
	let north = -Infinity;
	for (let at = 0; at < positions.length; at += stride) {
		const longitude = positions[at]!;
		const latitude = positions[at + 1]!;
		if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue;
		west = Math.min(west, longitude);
		south = Math.min(south, latitude);
		east = Math.max(east, longitude);
		north = Math.max(north, latitude);
	}
	return west === Infinity ? undefined : [west, south, east, north];
}

type GeometryLookup = Pick<ReturnType<typeof createAreaGeometryCache>, "get"> &
	Partial<Pick<ReturnType<typeof createAreaGeometryCache>, "packed">>;

/** The place of one area of a release, from its geometry. */
export function locateArea(
	cache: GeometryLookup,
	sources: ReturnType<typeof readGeometrySources>,
	geography: string,
	release: string,
	code: string,
): AreaLocationResult {
	if (!sources.has(`${geography}/${release}`)) return "no-geometry";
	if (cache.packed) {
		// Read each area only once on this pass. JSTS still needs GeoJSON,
		// but the location bounds can be read from contiguous coordinates.
		const packed = cache.packed(geography, release, code);
		if (!packed) return "no-geometry";
		return (
			storedAreaLocation(
				unpackGeometry(packed),
				locationBounds(packed),
			) ?? "no-interior-point"
		);
	}
	const geometry = cache.get(geography, release, code);
	if (!geometry) return "no-geometry";
	return storedAreaLocation(geometry) ?? "no-interior-point";
}

/** What a worker is given: consecutive areas of one release. */
export type AreaLocationJob = {
	geography: string;
	release: string;
	codes: string[];
};

export type AreaLocationPool = Pick<
	SyncWorkerPool<AreaLocationJob, AreaLocationResult[]>,
	"submit" | "take" | "size"
>;

/** The coordinate columns of v_area_location, in degrees. */
const AREA_LOCATION_COORDINATES = [
	"longitude",
	"latitude",
	"min_longitude",
	"min_latitude",
	"max_longitude",
	"max_latitude",
] as const;

/** Areas per job, small enough to keep every worker busy at the end. */
const JOB_AREAS = 2000;

/** Writes one row for every area version, including an explicit reason for gaps. */
export function writeAreaLocations(
	database: DatabaseSync,
	root: string,
	cache?: GeometryLookup,
	sources = readGeometrySources(root),
	centroids = readPublishedCentroids(root),
	// Geometry is read and its interior point found on worker threads, and
	// the rows are written here in the order they would be on one thread.
	// Limit concurrent geometry caches during assembly. A supplied cache
	// is the caller's own and is used in this thread.
	workers = cache ? 1 : workerCount("ATLAS_SQLITE_WORKERS", 2),
	/** Replaces the workers this would start, for a test. */
	pool?: AreaLocationPool,
) {
	// Whole microdegrees take 4 bytes a coordinate, not a REAL's 8;
	// v_area_location shows them as degrees.
	const columns = AREA_LOCATION_COORDINATES.map(
		(column) => `${column}_microdegrees`,
	);
	const all = (test: string) =>
		columns.map((column) => `${column} ${test}`).join(" AND ");
	database.exec(`CREATE TABLE area_location (
		area_version_id INTEGER PRIMARY KEY REFERENCES area_version(id),
		${columns.map((column) => `${column} INTEGER`).join(", ")},
		method TEXT CHECK (method IN ('polygon-interior-point', 'ons-population-weighted-2021')),
		gap TEXT CHECK (gap IN ('no-geometry', 'no-interior-point')),
		CHECK ((gap IS NULL AND method IS NOT NULL AND ${all("IS NOT NULL")} AND longitude_microdegrees BETWEEN min_longitude_microdegrees AND max_longitude_microdegrees AND latitude_microdegrees BETWEEN min_latitude_microdegrees AND max_latitude_microdegrees) OR
		(gap IS NOT NULL AND method IS NULL AND ${all("IS NULL")}))
	) STRICT;
	CREATE VIEW v_area_location AS SELECT area_version_id, ${AREA_LOCATION_COORDINATES.map((column) => `${microdegreesSql(`${column}_microdegrees`)} AS ${column}`).join(", ")}, method, gap FROM area_location`);
	const insert = database.prepare(
		"INSERT INTO area_location VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
	);
	const versions = database.prepare(
		`SELECT v.id, a.code, r.geography, r.release FROM area_version v JOIN area a ON a.id = v.area_id JOIN area_release r ON r.id = v.release_id ORDER BY r.geography, r.release, a.code`,
	);
	type Version = {
		id: number;
		code: string;
		geography: string;
		release: string;
	};
	const gap = (row: Version, reason: "no-geometry" | "no-interior-point") =>
		insert.run(row.id, null, null, null, null, null, null, null, reason);
	const write = (row: Version, location: AreaLocationResult) => {
		if (typeof location === "string") return gap(row, location);
		const published =
			row.geography === "outputArea" &&
			row.release === "2021-12-ew-bgc-v2"
				? centroids.get(row.code)
				: undefined;
		const usable =
			published &&
			published[0] >= fromMicrodegrees(location.minLongitude) &&
			published[0] <= fromMicrodegrees(location.maxLongitude) &&
			published[1] >= fromMicrodegrees(location.minLatitude) &&
			published[1] <= fromMicrodegrees(location.maxLatitude);
		const point = usable
			? [toMicrodegrees(published[0]), toMicrodegrees(published[1])]
			: location.longitude !== undefined &&
				  location.latitude !== undefined
				? [location.longitude, location.latitude]
				: undefined;
		if (!point) return gap(row, "no-interior-point");
		insert.run(
			row.id,
			point[0]!,
			point[1]!,
			location.minLongitude,
			location.minLatitude,
			location.maxLongitude,
			location.maxLatitude,
			usable ? "ons-population-weighted-2021" : "polygon-interior-point",
			null,
		);
	};
	const rows = function* (): Generator<Version> {
		for (const row of versions.iterate())
			yield {
				id: row.id as number,
				code: String(row.code),
				geography: String(row.geography),
				release: String(row.release),
			};
	};
	const own =
		pool === undefined && workers > 1
			? new SyncWorkerPool<AreaLocationJob, AreaLocationResult[]>(
					new URL("./areaLocationWorker.ts", import.meta.url),
					workers,
					{ root },
				)
			: undefined;
	const runner = pool ?? own;
	if (!runner) {
		const lookup = cache ?? createAreaGeometryCache(root, 1);
		for (const row of rows())
			write(
				row,
				locateArea(
					lookup,
					sources,
					row.geography,
					row.release,
					row.code,
				),
			);
		return;
	}
	try {
		// Jobs run ahead of the rows being written, so every worker has one
		// waiting; they are written in the order they were submitted.
		const pending: { rows: Version[]; ticket: number }[] = [];
		const flush = () => {
			const { rows: done, ticket } = pending.shift()!;
			const results = runner.take(ticket);
			for (const [at, row] of done.entries()) write(row, results[at]!);
		};
		let current: Version[] = [];
		const submit = () => {
			if (!current.length) return;
			pending.push({
				rows: current,
				ticket: runner.submit({
					geography: current[0]!.geography,
					release: current[0]!.release,
					codes: current.map((row) => row.code),
				}),
			});
			current = [];
			if (pending.length > runner.size * 2) flush();
		};
		for (const row of rows()) {
			const first = current[0];
			if (
				first &&
				(current.length >= JOB_AREAS ||
					first.geography !== row.geography ||
					first.release !== row.release)
			)
				submit();
			current.push(row);
		}
		submit();
		while (pending.length) flush();
	} finally {
		own?.close();
	}
}
