import type { MultiPolygon } from "polygon-clipping";
import {
	type BoundedClip,
	type ClipRequest,
	type ClipTask,
	type ClippingOperation,
} from "@uk-data-atlas/geometry";
import {
	type AreaGeometry,
	type CrosswalkSpatialIndex,
	areaMultiPolygon,
	roundedMultiPolygon,
} from "@uk-data-atlas/geography";
import { round } from "../geographies/areaOverlap.ts";
import {
	multiPolygonAreaM2,
	polygonWidthM,
} from "@uk-data-atlas/geometry/tiles";

// About a millimetre, then a centimetre, then ten centimetres: retries when
// polygon-clipping's sweep line fails on near-coincident edges. Which
// precision succeeds is unpredictable, and all are far below any sliver width.
export const RETRY_PRECISIONS = [1e8, 1e7, 1e6];

// The largest outlines, such as Scotland's, clip in a few seconds alone but
// can pass the clipper's timeout while every thread is busy. Past this many
// vertices a clip is given a tenth of a millisecond per vertex instead.
const LARGE_CLIP_VERTICES = 100_000;

const vertexCount = (geometry: MultiPolygon) =>
	geometry.reduce(
		(count, polygon) =>
			polygon.reduce((total, ring) => total + ring.length, count),
		0,
	);

/** One clip, given longer to run when its operands are very large. */
function* sizedClip(
	operation: ClippingOperation,
	first: MultiPolygon,
	second: MultiPolygon,
): Generator<ClipRequest, BoundedClip, BoundedClip> {
	const vertices = vertexCount(first) + vertexCount(second);
	return yield {
		operation,
		first,
		second,
		timeoutMs:
			vertices > LARGE_CLIP_VERTICES
				? Math.ceil(vertices / 10)
				: undefined,
	};
}

/**
 * One clip, retried at coarser precisions while polygon-clipping's sweep
 * line fails on near-coincident edges, or why it could not be made.
 */
function* clipRetried(
	operation: ClippingOperation,
	first: MultiPolygon,
	second: MultiPolygon,
): ClipTask<{ geometry: MultiPolygon } | { reason: string }> {
	let attempt = yield* sizedClip(operation, first, second);
	let reason = attempt.status === "failed" ? attempt.reason : "";
	for (const precision of RETRY_PRECISIONS) {
		if (attempt.status === "clipped") break;
		attempt = yield* sizedClip(
			operation,
			roundedMultiPolygon(first, precision),
			roundedMultiPolygon(second, precision),
		);
		if (attempt.status === "failed")
			reason += ` Retried at 1e-${Math.log10(precision)} degrees: ${attempt.reason}`;
	}
	return attempt.status === "clipped"
		? { geometry: attempt.geometry }
		: { reason };
}

// A loop rather than a spread: a difference can hold more pieces than a
// call has room for arguments.
const widestPieceM = (geometry: MultiPolygon) => {
	let widest = 0;
	for (const polygon of geometry)
		widest = Math.max(widest, polygonWidthM(polygon));
	return widest;
};

const sameGeometry = (source: AreaGeometry, target: AreaGeometry) => {
	if (
		!Number.isFinite(source.areaM2) ||
		source.areaM2 <= 0 ||
		source.areaM2 !== target.areaM2 ||
		source.pieces.length !== target.pieces.length
	)
		return false;
	return source.pieces.every(({ geometry }, polygonIndex) => {
		const other = target.pieces[polygonIndex]!.geometry;
		return (
			geometry.length === other.length &&
			geometry.every((ring, ringIndex) => {
				const otherRing = other[ringIndex]!;
				return (
					ring.length === otherRing.length &&
					ring.every(([x, y], pointIndex) => {
						const point = otherRing[pointIndex]!;
						return x === point[0] && y === point[1];
					})
				);
			})
		);
	});
};

/**
 * Where two releases of one code disagree: the symmetric difference of the
 * whole multipolygons, or why it could not be measured.
 */
const difference = (source: AreaGeometry, target: AreaGeometry) =>
	clipRetried("xor", areaMultiPolygon(source), areaMultiPolygon(target));

export type Measured = {
	widestDifferenceM: number;
	sourceShare: number;
	targetShare: number;
};

/**
 * The widest piece of two geometries' difference, and the share of each
 * their overlap covers, or why the clipper could not measure them.
 */
export function* measure(
	source: AreaGeometry,
	target: AreaGeometry,
): ClipTask<Measured | { reason: string }> {
	if (sameGeometry(source, target))
		return {
			widestDifferenceM: 0,
			sourceShare: 1,
			targetShare: 1,
		};
	const measured = yield* difference(source, target);
	if ("reason" in measured) return measured;
	// The overlap is what the difference leaves of the two areas.
	const overlapAreaM2 = Math.max(
		0,
		(source.areaM2 +
			target.areaM2 -
			multiPolygonAreaM2(measured.geometry)) /
			2,
	);
	return {
		widestDifferenceM: round(widestPieceM(measured.geometry), 1),
		sourceShare: round(Math.min(1, overlapAreaM2 / source.areaM2), 6),
		targetShare: round(Math.min(1, overlapAreaM2 / target.areaM2), 6),
	};
}

/**
 * The widest piece of `difference` another area of the other release holds:
 * land that changed hands. The rest belongs to no area there, such as coast
 * or estuary one release's generalised outline includes and the other's
 * leaves out, and moves no boundary between areas.
 */
function* claimedWidthM(
	difference: MultiPolygon,
	bounds: AreaGeometry["bounds"],
	areas: CrosswalkSpatialIndex<[string, AreaGeometry]>,
	code: string,
): ClipTask<number | { reason: string }> {
	if (difference.length === 0) return 0;
	let widest = 0;
	for (const [otherCode, other] of areas.query(bounds)) {
		if (otherCode === code) continue;
		const claimed = yield* clipRetried(
			"intersection",
			difference,
			areaMultiPolygon(other),
		);
		if ("reason" in claimed) return claimed;
		widest = Math.max(widest, widestPieceM(claimed.geometry));
	}
	return round(widest, 1);
}

/**
 * The widest piece of a shared code's difference that another area claims,
 * in either direction, or why it could not be measured.
 */
export function* claimedDifference(
	code: string,
	source: AreaGeometry,
	target: AreaGeometry,
	sources: CrosswalkSpatialIndex<[string, AreaGeometry]>,
	targets: CrosswalkSpatialIndex<[string, AreaGeometry]>,
): ClipTask<number | { reason: string }> {
	const lost = yield* clipRetried(
		"difference",
		areaMultiPolygon(source),
		areaMultiPolygon(target),
	);
	if ("reason" in lost) return lost;
	const gained = yield* clipRetried(
		"difference",
		areaMultiPolygon(target),
		areaMultiPolygon(source),
	);
	if ("reason" in gained) return gained;
	const toNeighbours = yield* claimedWidthM(
		lost.geometry,
		source.bounds,
		targets,
		code,
	);
	if (typeof toNeighbours !== "number") return toNeighbours;
	const fromNeighbours = yield* claimedWidthM(
		gained.geometry,
		target.bounds,
		sources,
		code,
	);
	if (typeof fromNeighbours !== "number") return fromNeighbours;
	return Math.max(toNeighbours, fromNeighbours);
}
