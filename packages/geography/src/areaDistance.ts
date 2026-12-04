import type { GeoJsonGeometry } from "./geometryTypes.ts";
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

const boundaryIndexes = new Map<GeoJsonGeometry, BoundaryIndex>();
const MAX_BOUNDARY_INDEXES = 48;
const DISTANCE_CELL_DEGREES = 0.025;
const MAX_SEGMENT_CELLS = 64;

const boundaryIndexFor = (geometry: GeoJsonGeometry): BoundaryIndex => {
	const cached = boundaryIndexes.get(geometry);
	if (cached) {
		boundaryIndexes.delete(geometry);
		boundaryIndexes.set(geometry, cached);
		return cached;
	}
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
	boundaryIndexes.set(geometry, index);
	if (boundaryIndexes.size > MAX_BOUNDARY_INDEXES)
		boundaryIndexes.delete(boundaryIndexes.keys().next().value!);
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

type SegmentTree = {
	bounds: GeometryBounds;
} & (
	{ left: SegmentTree; right: SegmentTree } | { start: number; end: number }
);

/**
 * Index consecutive runs of boundary segments by their bounding rectangles.
 * Segments adjacent in a ring tend to be close together, so most branches
 * cover a small part of the outline.
 */
const segmentTree = (
	segments: readonly BoundarySegment[],
	start: number,
	end: number,
): SegmentTree => {
	if (end - start <= 8) {
		const bounds: [number, number, number, number] = [
			Infinity,
			Infinity,
			-Infinity,
			-Infinity,
		];
		for (let at = start; at < end; at += 1) {
			const box = segments[at]!.bounds;
			bounds[0] = Math.min(bounds[0], box[0]);
			bounds[1] = Math.min(bounds[1], box[1]);
			bounds[2] = Math.max(bounds[2], box[2]);
			bounds[3] = Math.max(bounds[3], box[3]);
		}
		return { bounds, start, end };
	}
	const middle = start + Math.floor((end - start) / 2);
	const left = segmentTree(segments, start, middle);
	const right = segmentTree(segments, middle, end);
	return {
		bounds: [
			Math.min(left.bounds[0], right.bounds[0]),
			Math.min(left.bounds[1], right.bounds[1]),
			Math.max(left.bounds[2], right.bounds[2]),
			Math.max(left.bounds[3], right.bounds[3]),
		],
		left,
		right,
	};
};

const indexBoundary = (geometry: GeoJsonGeometry) => {
	const segments: BoundarySegment[] = [];
	for (const ring of ringsOf(geometry))
		for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
			const start = ring[j]!;
			const end = ring[i]!;
			segments.push({
				start,
				end,
				bounds: [
					Math.min(start[0], end[0]),
					Math.min(start[1], end[1]),
					Math.max(start[0], end[0]),
					Math.max(start[1], end[1]),
				],
			});
		}
	return { segments, root: segmentTree(segments, 0, segments.length) };
};

/**
 * Classify a box only when no boundary segment can reach it. A box touching
 * any segment envelope, including a hole or a whole island, needs clipping.
 */
export const boxContainment = (geometry: GeoJsonGeometry) => {
	const { segments, root } = indexBoundary(geometry);
	const contain = pointContainment(geometry, 0.0025);
	return (bounds: GeometryBounds): PointContainment => {
		const reaches = (node: SegmentTree): boolean => {
			if (!boundsIntersect(bounds, node.bounds)) return false;
			if ("left" in node)
				return reaches(node.left) || reaches(node.right);
			for (let at = node.start; at < node.end; at += 1)
				if (boundsIntersect(bounds, segments[at]!.bounds)) return true;
			return false;
		};
		return reaches(root) ? "boundary" : contain([bounds[0], bounds[1]]);
	};
};

/**
 * `distanceToBoundaryM` for many points against one geometry. Visit the
 * nearest bounding rectangles first and skip any that cannot improve the
 * result. Distances to candidate segments use the same tangent-plane
 * arithmetic as the unindexed calculation.
 */
export const boundaryDistanceFinder = (geometry: GeoJsonGeometry) => {
	const { segments, root } = indexBoundary(geometry);
	return (point: Coordinate): number => {
		const longitude = point[0];
		const latitude = point[1];
		const scale = metresPerDegree(latitude);
		const gapSquared = (bounds: GeometryBounds) => {
			const x =
				Math.max(0, bounds[0] - point[0], point[0] - bounds[2]) *
				scale.longitude;
			const y =
				Math.max(0, bounds[1] - point[1], point[1] - bounds[3]) *
				scale.latitude;
			return x * x + y * y;
		};
		let nearest = Infinity;
		let limitSquared = Infinity;
		const visit = (node: SegmentTree, gap: number) => {
			if (gap > limitSquared) return;
			if ("start" in node) {
				for (let at = node.start; at < node.end; at += 1) {
					const segment = segments[at]!;
					if (gapSquared(segment.bounds) > limitSquared) continue;
					const distance = segmentDistance(
						(segment.start[0] - longitude) * scale.longitude,
						(segment.start[1] - latitude) * scale.latitude,
						(segment.end[0] - longitude) * scale.longitude,
						(segment.end[1] - latitude) * scale.latitude,
					);
					if (distance >= nearest) continue;
					nearest = distance;
					limitSquared = (nearest + 1e-6) ** 2;
				}
				return;
			}
			const leftGap = gapSquared(node.left.bounds);
			const rightGap = gapSquared(node.right.bounds);
			if (leftGap <= rightGap) {
				visit(node.left, leftGap);
				visit(node.right, rightGap);
			} else {
				visit(node.right, rightGap);
				visit(node.left, leftGap);
			}
		};
		visit(root, 0);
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
