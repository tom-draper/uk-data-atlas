import type { GeoJsonGeometry } from "./geometryTypes.ts";
import { WeightedCache } from "./weightedCache.ts";

export type Coordinate = [longitude: number, latitude: number];
import type { GeometryBounds } from "./geometryTypes.ts";
export type { GeometryBounds } from "./geometryTypes.ts";
export type PointContainment = "interior" | "boundary" | "outside";

const EPSILON = 1e-12;

const isCoordinate = (value: unknown): value is Coordinate =>
	Array.isArray(value) &&
	value.length >= 2 &&
	typeof value[0] === "number" &&
	Number.isFinite(value[0]) &&
	typeof value[1] === "number" &&
	Number.isFinite(value[1]);

const coordinatesOf = (value: unknown): Coordinate[] => {
	if (isCoordinate(value)) return [[value[0], value[1]]];
	return Array.isArray(value) ? value.flatMap(coordinatesOf) : [];
};

export const geometryBounds = (
	geometry: GeoJsonGeometry,
): GeometryBounds | undefined => {
	let west = Infinity;
	let south = Infinity;
	let east = -Infinity;
	let north = -Infinity;

	const include = (value: unknown) => {
		if (isCoordinate(value)) {
			const longitude = value[0];
			const latitude = value[1];
			west = Math.min(west, longitude);
			south = Math.min(south, latitude);
			east = Math.max(east, longitude);
			north = Math.max(north, latitude);
		} else if (Array.isArray(value)) {
			for (const part of value) include(part);
		}
	};
	const visit = (part: GeoJsonGeometry) => {
		if (part.type === "GeometryCollection") {
			for (const child of part.geometries ?? []) visit(child);
		} else {
			include(part.coordinates);
		}
	};
	visit(geometry);
	return west === Infinity ? undefined : [west, south, east, north];
};

export const pointInBounds = (point: Coordinate, bounds: GeometryBounds) =>
	point[0] >= bounds[0] - EPSILON &&
	point[0] <= bounds[2] + EPSILON &&
	point[1] >= bounds[1] - EPSILON &&
	point[1] <= bounds[3] + EPSILON;

type PreparedRing = {
	coordinates: Coordinate[];
	bounds: GeometryBounds;
	latitudeBuckets: Map<number, number[]> | undefined;
	bucketDegrees: number | null;
};
type PreparedPolygon = { rings: PreparedRing[] };
type PreparedGeometry =
	| {
			type: "Polygon" | "MultiPolygon";
			polygons: PreparedPolygon[];
			polygonBands?: Map<number, PreparedPolygon[]>;
	  }
	| { type: "GeometryCollection"; geometries: PreparedGeometry[] }
	| { type: "Other" };

// Keep only a bounded working set: a full API build checks many releases and
// retaining every prepared ring would duplicate several gigabytes of geometry.
// Weighed in positions: a ward has hundreds and a coastline has hundreds of
// thousands, at some 70 bytes each with the geometry they index.
const MAX_PREPARED_POSITIONS = 300_000;
const preparedGeometries = new WeightedCache<GeoJsonGeometry, PreparedGeometry>(
	MAX_PREPARED_POSITIONS,
);
const RING_LATITUDE_BUCKET_DEGREES = 0.025;
// Bands fitted to a ring are no taller than this, and no shorter than leaves
// this many edges to a band were each edge in only one.
const MAX_FITTED_BUCKET_DEGREES = 0.0025;
const EDGES_PER_FITTED_BUCKET = 4;
/** Bands of a given height, bands fitted to each ring's detail, or none. */
type Buckets = number | "fitted" | null;
const POLYGON_BAND_DEGREES = 0.1;
const polygonBand = (latitude: number) =>
	Math.floor(latitude / POLYGON_BAND_DEGREES);

const fittedBucketDegrees = (ring: Coordinate[]) => {
	let south = Infinity;
	let north = -Infinity;
	for (const point of ring) {
		south = Math.min(south, point[1]);
		north = Math.max(north, point[1]);
	}
	const fitted = ((north - south) * EDGES_PER_FITTED_BUCKET) / ring.length;
	// Far above EPSILON, by which edges are widened as they are banded.
	return Math.min(MAX_FITTED_BUCKET_DEGREES, Math.max(fitted, 1e-6));
};

const prepareRing = (
	value: unknown,
	buckets: Buckets,
): PreparedRing | undefined => {
	if (!Array.isArray(value)) return undefined;
	// The ring itself where every position is usable, as nearly all are.
	const coordinates: Coordinate[] = value.every(isCoordinate)
		? value
		: value.filter(isCoordinate);
	if (coordinates.length < 3) return undefined;
	const bucketDegrees =
		buckets === "fitted" ? fittedBucketDegrees(coordinates) : buckets;
	let west = Infinity;
	let south = Infinity;
	let east = -Infinity;
	let north = -Infinity;
	const latitudeBuckets =
		bucketDegrees === null ? undefined : new Map<number, number[]>();
	for (
		let index = 0, previous = coordinates.length - 1;
		index < coordinates.length;
		previous = index++
	) {
		const longitude = coordinates[index]![0];
		const latitude = coordinates[index]![1];
		west = Math.min(west, longitude);
		south = Math.min(south, latitude);
		east = Math.max(east, longitude);
		north = Math.max(north, latitude);
		if (bucketDegrees === null || !latitudeBuckets) continue;
		const previousLatitude = coordinates[previous]![1];
		const minBucket = Math.floor(
			(Math.min(previousLatitude, latitude) - EPSILON) / bucketDegrees,
		);
		const maxBucket = Math.floor(
			(Math.max(previousLatitude, latitude) + EPSILON) / bucketDegrees,
		);
		for (let bucket = minBucket; bucket <= maxBucket; bucket++) {
			const indices = latitudeBuckets.get(bucket);
			if (indices) indices.push(index);
			else latitudeBuckets.set(bucket, [index]);
		}
	}
	return {
		coordinates,
		bounds: [west, south, east, north],
		latitudeBuckets,
		bucketDegrees,
	};
};

const preparePolygon = (
	value: unknown,
	buckets: Buckets,
): PreparedPolygon | undefined => {
	if (!Array.isArray(value)) return undefined;
	const rings = value.flatMap((ring) => {
		const prepared = prepareRing(ring, buckets);
		return prepared ? [prepared] : [];
	});
	return rings.length ? { rings } : undefined;
};

/** Narrow the candidates for coastlines with many disconnected polygons. */
const indexPolygonBands = (polygons: PreparedPolygon[]) => {
	const bands = new Map<number, PreparedPolygon[]>();
	for (const polygon of polygons) {
		const [, south, , north] = polygon.rings[0]!.bounds;
		const first = polygonBand(south - EPSILON);
		const last = polygonBand(north + EPSILON);
		for (let band = first; band <= last; band += 1) {
			const candidates = bands.get(band);
			if (candidates) candidates.push(polygon);
			else bands.set(band, [polygon]);
		}
	}
	return bands;
};

const prepareUncached = (
	geometry: GeoJsonGeometry,
	buckets: Buckets = RING_LATITUDE_BUCKET_DEGREES,
): PreparedGeometry => {
	if (geometry.type === "Polygon") {
		const polygon = preparePolygon(geometry.coordinates, buckets);
		return { type: "Polygon", polygons: polygon ? [polygon] : [] };
	}
	if (geometry.type === "MultiPolygon") {
		const polygons = Array.isArray(geometry.coordinates)
			? geometry.coordinates.flatMap((polygon) => {
					const result = preparePolygon(polygon, buckets);
					return result ? [result] : [];
				})
			: [];
		return {
			type: "MultiPolygon",
			polygons,
			...(polygons.length > 32
				? { polygonBands: indexPolygonBands(polygons) }
				: {}),
		};
	}
	if (geometry.type === "GeometryCollection")
		return {
			type: "GeometryCollection",
			geometries: (geometry.geometries ?? []).map((part) =>
				prepareUncached(part, buckets),
			),
		};
	return { type: "Other" };
};

const preparedPositions = (prepared: PreparedGeometry): number => {
	if (prepared.type === "Other") return 1;
	if (prepared.type === "GeometryCollection")
		return prepared.geometries.reduce(
			(total, part) => total + preparedPositions(part),
			1,
		);
	let positions = 1;
	for (const { rings } of prepared.polygons)
		for (const ring of rings) positions += ring.coordinates.length;
	return positions;
};

const prepareGeometry = (geometry: GeoJsonGeometry): PreparedGeometry => {
	const cached = preparedGeometries.get(geometry);
	if (cached) return cached;
	const prepared = prepareUncached(geometry);
	preparedGeometries.set(geometry, prepared, preparedPositions(prepared));
	return prepared;
};

const pointInRing = (
	point: Coordinate,
	ring: PreparedRing,
): PointContainment => {
	if (!pointInBounds(point, ring.bounds)) return "outside";
	const coordinates = ring.coordinates;
	const candidates =
		ring.bucketDegrees === null
			? undefined
			: (ring.latitudeBuckets!.get(
					Math.floor(point[1] / ring.bucketDegrees),
				) ?? []);
	const length = candidates?.length ?? coordinates.length;
	const longitude = point[0];
	const latitude = point[1];
	let inside = false;
	for (let at = 0; at < length; at++) {
		const index = candidates?.[at] ?? at;
		const start = coordinates[
			index === 0 ? coordinates.length - 1 : index - 1
		] as Coordinate;
		const end = coordinates[index] as Coordinate;
		const startLatitude = start[1];
		const endLatitude = end[1];
		// Most edges in a band pass wholly above or below the point.
		if (
			startLatitude < endLatitude
				? latitude < startLatitude - EPSILON ||
					latitude > endLatitude + EPSILON
				: latitude < endLatitude - EPSILON ||
					latitude > startLatitude + EPSILON
		)
			continue;
		const startLongitude = start[0];
		const endLongitude = end[0];
		const cross =
			(longitude - startLongitude) * (endLatitude - startLatitude) -
			(latitude - startLatitude) * (endLongitude - startLongitude);
		if (
			Math.abs(cross) <= EPSILON &&
			longitude >= Math.min(startLongitude, endLongitude) - EPSILON &&
			longitude <= Math.max(startLongitude, endLongitude) + EPSILON
		)
			return "boundary";
		if (
			startLatitude > latitude !== endLatitude > latitude &&
			longitude <
				((endLongitude - startLongitude) * (latitude - startLatitude)) /
					(endLatitude - startLatitude) +
					startLongitude
		)
			inside = !inside;
	}
	return inside ? "interior" : "outside";
};

const pointInPolygon = (
	point: Coordinate,
	polygon: PreparedPolygon,
): PointContainment => {
	const outerRing = polygon.rings[0];
	if (!outerRing) return "outside";
	const outer = pointInRing(point, outerRing);
	if (outer === "outside") return "outside";
	for (let at = 1; at < polygon.rings.length; at += 1) {
		const containment = pointInRing(point, polygon.rings[at]!);
		if (containment === "boundary") return "boundary";
		if (containment === "interior") return "outside";
	}
	return outer;
};

const strongest = (left: PointContainment, right: PointContainment) =>
	left === "interior" || right === "interior"
		? "interior"
		: left === "boundary" || right === "boundary"
			? "boundary"
			: "outside";

/**
 * The API considers a point on an exterior or hole ring to belong to the area
 * and labels it `boundary`. This avoids arbitrary exclusion at shared borders;
 * callers receive every matching area at a shared edge.
 */
const containPreparedPoint = (
	point: Coordinate,
	prepared: PreparedGeometry,
): PointContainment => {
	if (prepared.type === "Polygon" || prepared.type === "MultiPolygon") {
		const candidates = prepared.polygonBands
			? prepared.polygonBands.get(polygonBand(point[1]))
			: prepared.polygons;
		if (!candidates) return "outside";
		let status: PointContainment = "outside";
		for (const polygon of candidates) {
			const containment = pointInPolygon(point, polygon);
			if (containment === "interior") return containment;
			if (containment === "boundary") status = containment;
		}
		return status;
	}
	if (prepared.type === "GeometryCollection") {
		return prepared.geometries.reduce(
			(status, part) =>
				strongest(status, containPreparedPoint(point, part)),
			"outside" as PointContainment,
		);
	}
	return "outside";
};

export const containPoint = (
	point: Coordinate,
	geometry: GeoJsonGeometry,
): PointContainment => containPreparedPoint(point, prepareGeometry(geometry));

/**
 * `containPoint` for one geometry tested again and again, prepared once and
 * held by the caller rather than in the shared, bounded working set, where a
 * stream of other geometries would push it out between tests. Bands fitted
 * to the outline suit a detailed one tested at many points: each test then
 * walks the few edges level with its point. Pass null for the buckets when
 * only a few points will be tested.
 */
export const pointContainment = (
	geometry: GeoJsonGeometry,
	buckets: Buckets = RING_LATITUDE_BUCKET_DEGREES,
) => {
	const prepared = prepareUncached(geometry, buckets);
	return (point: Coordinate): PointContainment =>
		containPreparedPoint(point, prepared);
};

export const boundsIntersect = (left: GeometryBounds, right: GeometryBounds) =>
	left[0] <= right[2] + EPSILON &&
	right[0] <= left[2] + EPSILON &&
	left[1] <= right[3] + EPSILON &&
	right[1] <= left[3] + EPSILON;

/** Every corner of `inner` lies within `outer`. */
export const boundsWithin = (inner: GeometryBounds, outer: GeometryBounds) =>
	inner[0] >= outer[0] - EPSILON &&
	inner[1] >= outer[1] - EPSILON &&
	inner[2] <= outer[2] + EPSILON &&
	inner[3] <= outer[3] + EPSILON;

/**
 * Liang-Barsky: does any part of the segment fall inside the rectangle? The
 * parametric range of the segment is clipped against each of the four edges in
 * turn, and survives only where the two meet.
 */
const segmentMeetsBounds = (
	[startLongitude, startLatitude]: Coordinate,
	[endLongitude, endLatitude]: Coordinate,
	bounds: GeometryBounds,
) => {
	const deltaLongitude = endLongitude - startLongitude;
	const deltaLatitude = endLatitude - startLatitude;
	let enter = 0;
	let leave = 1;
	const clip = (edge: number, distance: number) => {
		// Parallel to this edge: inside it, or nowhere near it.
		if (edge === 0) return distance >= -EPSILON;
		const crossing = distance / edge;
		if (edge < 0) {
			if (crossing > leave) return false;
			if (crossing > enter) enter = crossing;
		} else {
			if (crossing < enter) return false;
			if (crossing < leave) leave = crossing;
		}
		return true;
	};
	return (
		clip(-deltaLongitude, startLongitude - bounds[0]) &&
		clip(deltaLongitude, bounds[2] - startLongitude) &&
		clip(-deltaLatitude, startLatitude - bounds[1]) &&
		clip(deltaLatitude, bounds[3] - startLatitude)
	);
};

export const ringsOf = (geometry: GeoJsonGeometry): Coordinate[][] => {
	if (geometry.type === "GeometryCollection")
		return (geometry.geometries ?? []).flatMap(ringsOf);
	const polygons =
		geometry.type === "Polygon"
			? [geometry.coordinates]
			: geometry.type === "MultiPolygon"
				? geometry.coordinates
				: [];
	return (Array.isArray(polygons) ? polygons : []).flatMap((polygon) =>
		(Array.isArray(polygon) ? polygon : []).map((ring) =>
			coordinatesOf(ring),
		),
	);
};

/**
 * Does the geometry meet the rectangle at all? Exact, not a bounding-box
 * approximation.
 *
 * Either some edge of the geometry passes through the rectangle, or none does
 * and the rectangle lies wholly inside or wholly outside, which one corner
 * settles. Testing that corner against the geometry rather than against an
 * outer ring is what keeps a rectangle sitting in a lake out of the answer.
 */
export const geometryMeetsBounds = (
	geometry: GeoJsonGeometry,
	bounds: GeometryBounds,
): boolean => {
	for (const ring of ringsOf(geometry)) {
		for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
			if (segmentMeetsBounds(ring[j]!, ring[i]!, bounds)) return true;
		}
	}
	// One corner of one box, so an index would cost more than it saves.
	return (
		pointContainment(geometry, null)([bounds[0], bounds[1]]) !== "outside"
	);
};
