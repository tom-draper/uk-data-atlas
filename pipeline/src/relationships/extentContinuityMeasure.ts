import type { MultiPolygon } from "polygon-clipping";
import { type ClipTask, clipStep } from "@uk-data-atlas/geometry";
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

// About a millimetre. Rounding only feeds a retry, when polygon-clipping's
// sweep line fails on near-coincident edges.
const RETRY_PRECISION = 1e8;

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
 * One clip, retried at a millimetre's precision if polygon-clipping's sweep
 * line fails on near-coincident edges, or why it could not be made.
 */
function* clipRetried(
	operation: "difference" | "intersection",
	first: MultiPolygon,
	second: MultiPolygon,
): ClipTask<{ geometry: MultiPolygon } | { reason: string }> {
	const attempt = yield* clipStep(operation, first, second);
	if (attempt.status === "clipped") return { geometry: attempt.geometry };
	const retry = yield* clipStep(
		operation,
		roundedMultiPolygon(first, RETRY_PRECISION),
		roundedMultiPolygon(second, RETRY_PRECISION),
	);
	return retry.status === "clipped"
		? { geometry: retry.geometry }
		: {
				reason: `${attempt.reason} Retried at 1e-8 degrees: ${retry.reason}`,
			};
}

/**
 * Where two releases of one code disagree: the symmetric difference of the
 * whole multipolygons, retried at a millimetre's precision if the clipper
 * fails, or why it could not be measured.
 */
function* difference(
	source: AreaGeometry,
	target: AreaGeometry,
): ClipTask<{ geometry: MultiPolygon } | { reason: string }> {
	const first = yield* clipStep(
		"xor",
		areaMultiPolygon(source),
		areaMultiPolygon(target),
	);
	if (first.status === "clipped") return { geometry: first.geometry };
	const retry = yield* clipStep(
		"xor",
		areaMultiPolygon(source, RETRY_PRECISION),
		areaMultiPolygon(target, RETRY_PRECISION),
	);
	return retry.status === "clipped"
		? { geometry: retry.geometry }
		: {
				reason: `${first.reason} Retried at 1e-8 degrees: ${retry.reason}`,
			};
}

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
		widestDifferenceM: round(
			Math.max(0, ...measured.geometry.map(polygonWidthM)),
			1,
		),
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
		widest = Math.max(widest, ...claimed.geometry.map(polygonWidthM));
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
