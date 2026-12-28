import type { GeoJsonGeometry } from "./geometryTypes.ts";
import { WeightedCache } from "./weightedCache.ts";
import {
	boundsIntersect,
	containPoint,
	pointContainment,
	ringsOf,
	type Coordinate,
	type GeometryBounds,
	type PointContainment,
} from "./geometryPointContainment.ts";

// WGS 84 ellipsoid.
const A = 6378137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);

/**
 * Metres per degree of longitude and of latitude at a latitude, from the
 * ellipsoid's radii of curvature there.
 */
export const metresPerDegree = (latitude: number) => {
	const sinLat = Math.sin((latitude * Math.PI) / 180);
	const w = Math.sqrt(1 - E2 * sinLat * sinLat);
	const meridional = (A * (1 - E2)) / (w * w * w);
	const primeVertical = (A / w) * Math.sqrt(1 - sinLat * sinLat);
	return {
		longitude: (primeVertical * Math.PI) / 180,
		latitude: (meridional * Math.PI) / 180,
	};
};

export const DISTANCE_METHOD =
	"Ground distance on the WGS 84 ellipsoid in a plane tangent at the point, scaled by the radii of curvature at its latitude. Within the 50 km a lookup reaches, this departs from the geodesic by less than a tenth of a percent.";

/** A point's position in metres east and north of an origin, in its tangent plane. */
const planar = (origin: Coordinate) => {
	const scale = metresPerDegree(origin[1]);
	return ([longitude, latitude]: Coordinate): [number, number] => [
		(longitude - origin[0]) * scale.longitude,
		(latitude - origin[1]) * scale.latitude,
	];
};

const segmentDistance = (
	startX: number,
	startY: number,
	endX: number,
	endY: number,
) => {
	const deltaX = endX - startX;
	const deltaY = endY - startY;
	const lengthSquared = deltaX * deltaX + deltaY * deltaY;
	const along =
		lengthSquared === 0
			? 0
			: Math.max(
					0,
					Math.min(
						1,
						-(startX * deltaX + startY * deltaY) / lengthSquared,
					),
				);
	return Math.hypot(startX + along * deltaX, startY + along * deltaY);
};

type BoundarySegment = {
	start: Coordinate;
	end: Coordinate;
	bounds: GeometryBounds;
};
type BoundaryIndex = {
	segments: BoundarySegment[];
	cells: Map<string, number[]>;
	longSegments: number[];
};

// Weighed in segments, at some 200 bytes each.
const MAX_BOUNDARY_SEGMENTS = 100_000;
const boundaryIndexes = new WeightedCache<GeoJsonGeometry, BoundaryIndex>(
	MAX_BOUNDARY_SEGMENTS,
);
const DISTANCE_CELL_DEGREES = 0.025;
const MAX_SEGMENT_CELLS = 64;

const boundaryIndexFor = (geometry: GeoJsonGeometry): BoundaryIndex => {
	const cached = boundaryIndexes.get(geometry);
	if (cached) return cached;
	const index: BoundaryIndex = {
		segments: [],
		cells: new Map(),
		longSegments: [],
	};
	for (const ring of ringsOf(geometry)) {
		for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
			const start = ring[j]!;
			const end = ring[i]!;
			const segmentIndex = index.segments.length;
			index.segments.push({
				start,
				end,
				bounds: [
					Math.min(start[0], end[0]),
					Math.min(start[1], end[1]),
					Math.max(start[0], end[0]),
					Math.max(start[1], end[1]),
				],
			});
			const west = Math.floor(
				Math.min(start[0], end[0]) / DISTANCE_CELL_DEGREES,
			);
			const east = Math.floor(
				Math.max(start[0], end[0]) / DISTANCE_CELL_DEGREES,
			);
			const south = Math.floor(
				Math.min(start[1], end[1]) / DISTANCE_CELL_DEGREES,
			);
			const north = Math.floor(
				Math.max(start[1], end[1]) / DISTANCE_CELL_DEGREES,
			);
			const cells = (east - west + 1) * (north - south + 1);
			if (cells > MAX_SEGMENT_CELLS) {
				index.longSegments.push(segmentIndex);
				continue;
			}
			for (let x = west; x <= east; x++)
				for (let y = south; y <= north; y++) {
					const key = `${x}/${y}`;
					const segments = index.cells.get(key) ?? [];
					segments.push(segmentIndex);
					index.cells.set(key, segments);
				}
		}
	}
	boundaryIndexes.set(geometry, index, index.segments.length + 1);
	return index;
};

/** Metres from a point to the nearest edge of any ring, holes included. */
export const distanceToBoundaryM = (
	point: Coordinate,
	geometry: GeoJsonGeometry,
): number => {
	const toPlane = planar(point);
	let nearest = Infinity;
	for (const ring of ringsOf(geometry)) {
		const projected = ring.map(toPlane);
		for (
			let i = 0, j = projected.length - 1;
			i < projected.length;
			j = i++
		) {
			const [startX, startY] = projected[j]!;
			const [endX, endY] = projected[i]!;
			nearest = Math.min(
				nearest,
				segmentDistance(startX, startY, endX, endY),
			);
		}
	}
	return nearest;
};

// Runs of boundary edges this short are searched one by one.
const LEAF_EDGES = 8;

/**
 * Every boundary edge as start and end coordinates, four numbers each, under
 * a binary tree of envelopes. Edges adjacent in a ring tend to be close
 * together, so most branches cover a small part of the outline. Node `n` has
 * children `2n + 1` and `2n + 2`, which halve its run of edges.
 */
const indexBoundary = (geometry: GeoJsonGeometry) => {
	const rings = ringsOf(geometry);
	const count = rings.reduce((total, ring) => total + ring.length, 0);
	const edges = new Float64Array(count * 4);
	let cursor = 0;
	for (const ring of rings) {
		let previous = ring[ring.length - 1]!;
		for (const point of ring) {
			edges[cursor++] = previous[0];
			edges[cursor++] = previous[1];
			edges[cursor++] = point[0];
			edges[cursor++] = point[1];
			previous = point;
		}
	}
	let nodes = 1;
	for (let run = count; run > LEAF_EDGES; run = Math.ceil(run / 2))
		nodes = nodes * 2 + 1;
	const envelopes = new Float64Array(nodes * 4);
	const enclose = (node: number, start: number, end: number) => {
		let west = Infinity;
		let south = Infinity;
		let east = -Infinity;
		let north = -Infinity;
		if (end - start <= LEAF_EDGES) {
			for (let at = start * 4; at < end * 4; at += 2) {
				west = Math.min(west, edges[at]!);
				south = Math.min(south, edges[at + 1]!);
				east = Math.max(east, edges[at]!);
				north = Math.max(north, edges[at + 1]!);
			}
		} else {
			const middle = (start + end) >> 1;
			enclose(node * 2 + 1, start, middle);
			enclose(node * 2 + 2, middle, end);
			const left = (node * 2 + 1) * 4;
			const right = left + 4;
			west = Math.min(envelopes[left]!, envelopes[right]!);
			south = Math.min(envelopes[left + 1]!, envelopes[right + 1]!);
			east = Math.max(envelopes[left + 2]!, envelopes[right + 2]!);
			north = Math.max(envelopes[left + 3]!, envelopes[right + 3]!);
		}
		envelopes[node * 4] = west;
		envelopes[node * 4 + 1] = south;
		envelopes[node * 4 + 2] = east;
		envelopes[node * 4 + 3] = north;
	};
	enclose(0, 0, count);
	return { count, edges, envelopes };
};

/**
 * Classify a box only when no boundary segment can reach it. A box touching
 * any segment envelope, including a hole or a whole island, needs clipping.
 */
export const boxContainment = (geometry: GeoJsonGeometry) => {
	const { count, edges, envelopes } = indexBoundary(geometry);
	const contain = pointContainment(geometry, "fitted");
	return (bounds: GeometryBounds): PointContainment => {
		const reaches = (node: number, start: number, end: number): boolean => {
			const at = node * 4;
			if (
				!boundsIntersect(bounds, [
					envelopes[at]!,
					envelopes[at + 1]!,
					envelopes[at + 2]!,
					envelopes[at + 3]!,
				])
			)
				return false;
			if (end - start > LEAF_EDGES) {
				const middle = (start + end) >> 1;
				return (
					reaches(node * 2 + 1, start, middle) ||
					reaches(node * 2 + 2, middle, end)
				);
			}
			for (let edge = start * 4; edge < end * 4; edge += 4)
				if (
					boundsIntersect(bounds, [
						Math.min(edges[edge]!, edges[edge + 2]!),
						Math.min(edges[edge + 1]!, edges[edge + 3]!),
						Math.max(edges[edge]!, edges[edge + 2]!),
						Math.max(edges[edge + 1]!, edges[edge + 3]!),
					])
				)
					return true;
			return false;
		};
		return reaches(0, 0, count)
			? "boundary"
			: contain([bounds[0], bounds[1]]);
	};
};

/**
 * `distanceToBoundaryM` for many points against one geometry. Visit the
 * nearest bounding rectangles first and skip any that cannot improve the
 * result. Distances to candidate segments use the same tangent-plane
 * arithmetic as the unindexed calculation.
 */
export const boundaryDistanceFinder = (geometry: GeoJsonGeometry) => {
	const { count, edges, envelopes } = indexBoundary(geometry);
	return ([longitude, latitude]: Coordinate): number => {
		const scale = metresPerDegree(latitude);
		const gapSquared = (node: number) => {
			const at = node * 4;
			const x =
				Math.max(
					0,
					envelopes[at]! - longitude,
					longitude - envelopes[at + 2]!,
				) * scale.longitude;
			const y =
				Math.max(
					0,
					envelopes[at + 1]! - latitude,
					latitude - envelopes[at + 3]!,
				) * scale.latitude;
			return x * x + y * y;
		};
		let nearest = Infinity;
		let limitSquared = Infinity;
		const visit = (
			node: number,
			start: number,
			end: number,
			gap: number,
		) => {
			if (gap > limitSquared) return;
			if (end - start > LEAF_EDGES) {
				const middle = (start + end) >> 1;
				const left = node * 2 + 1;
				const right = left + 1;
				const leftGap = gapSquared(left);
				const rightGap = gapSquared(right);
				if (leftGap <= rightGap) {
					visit(left, start, middle, leftGap);
					visit(right, middle, end, rightGap);
				} else {
					visit(right, middle, end, rightGap);
					visit(left, start, middle, leftGap);
				}
				return;
			}
			for (let edge = start * 4; edge < end * 4; edge += 4) {
				const startX = (edges[edge]! - longitude) * scale.longitude;
				const startY = (edges[edge + 1]! - latitude) * scale.latitude;
				const endX = (edges[edge + 2]! - longitude) * scale.longitude;
				const endY = (edges[edge + 3]! - latitude) * scale.latitude;
				const x = Math.max(
					0,
					Math.min(startX, endX),
					-Math.max(startX, endX),
				);
				const y = Math.max(
					0,
					Math.min(startY, endY),
					-Math.max(startY, endY),
				);
				if (x * x + y * y > limitSquared) continue;
				const distance = segmentDistance(startX, startY, endX, endY);
				if (distance >= nearest) continue;
				nearest = distance;
				limitSquared = (nearest + 1e-6) ** 2;
			}
		};
		visit(0, 0, count, 0);
		return nearest;
	};
};

/**
 * Metres from a point to the nearest edge of a geometry, when some edge is
 * within `withinM`; undefined otherwise. Edges whose bounding box is further
 * than that are skipped without projecting them, so checking many points
 * against a detailed boundary stays cheap.
 */
export const boundaryDistanceWithinM = (
	point: Coordinate,
	geometry: GeoJsonGeometry,
	withinM: number,
): number | undefined => {
	const scale = metresPerDegree(point[1]);
	const reachX = withinM / scale.longitude;
	const reachY = withinM / scale.latitude;
	const toPlane = planar(point);
	let nearest: number | undefined;
	const index = boundaryIndexFor(geometry);
	const west = Math.floor((point[0] - reachX) / DISTANCE_CELL_DEGREES);
	const east = Math.floor((point[0] + reachX) / DISTANCE_CELL_DEGREES);
	const south = Math.floor((point[1] - reachY) / DISTANCE_CELL_DEGREES);
	const north = Math.floor((point[1] + reachY) / DISTANCE_CELL_DEGREES);
	const candidateCount = (east - west + 1) * (north - south + 1);
	const candidates = new Set(index.longSegments);
	if (candidateCount <= 5_000) {
		for (let x = west; x <= east; x++)
			for (let y = south; y <= north; y++)
				for (const segment of index.cells.get(`${x}/${y}`) ?? [])
					candidates.add(segment);
	} else {
		for (let segment = 0; segment < index.segments.length; segment++)
			candidates.add(segment);
	}
	for (const segmentIndex of candidates) {
		const segment = index.segments[segmentIndex]!;
		const [minX, minY, maxX, maxY] = segment.bounds;
		if (
			minX > point[0] + reachX ||
			maxX < point[0] - reachX ||
			minY > point[1] + reachY ||
			maxY < point[1] - reachY
		)
			continue;
		const [startX, startY] = toPlane(segment.start);
		const [endX, endY] = toPlane(segment.end);
		const distance = segmentDistance(startX, startY, endX, endY);
		if (
			distance <= withinM &&
			(nearest === undefined || distance < nearest)
		)
			nearest = distance;
	}
	return nearest;
};

/** Metres from a point to an area: zero when the point is on or inside it. */
export const distanceToGeometryM = (
	point: Coordinate,
	geometry: GeoJsonGeometry,
): number =>
	containPoint(point, geometry) === "outside"
		? distanceToBoundaryM(point, geometry)
		: 0;

/**
 * Metres from a point to the nearest part of a bounding box, in the same
 * tangent plane: never more than the distance to anything inside it, so it
 * rules areas out without walking their rings.
 */
export const distanceToBoundsM = (
	point: Coordinate,
	bounds: GeometryBounds,
): number => {
	const scale = metresPerDegree(point[1]);
	return Math.hypot(
		Math.max(bounds[0] - point[0], 0, point[0] - bounds[2]) *
			scale.longitude,
		Math.max(bounds[1] - point[1], 0, point[1] - bounds[3]) *
			scale.latitude,
	);
};
