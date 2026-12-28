import { clipPacked, packGeometry, unpackGeometry } from "./kernel.ts";
import { outlineOf, trimTo, type Outline } from "./trim.ts";
import type { MultiPolygon, Polygon } from "@uk-data-atlas/geography";

type Bounds = [west: number, south: number, east: number, north: number];
type Piece = { geometry: Polygon; bounds: Bounds };

/**
 * The polygon-clipping release whose results the kernel gives, bit for bit
 * but for the sign of a zero.
 */
export const CLIPPING_VERSION = "0.15.7";

// A piece meets several others, so each is packed once.
const outlines = new WeakMap<Polygon, Outline>();

const outlineFor = ({ geometry }: Piece) => {
	let outline = outlines.get(geometry);
	if (!outline) {
		outline = outlineOf(packGeometry(geometry));
		outlines.set(geometry, outline);
	}
	return outline;
};

/**
 * Two pieces' intersection. They meet only within both their envelopes, so
 * each is trimmed to that shared box before the costly intersection: two
 * neighbours are then compared along their shared border rather than in full.
 */
export const intersectWithin = (left: Piece, right: Piece): MultiPolygon => {
	const box: Bounds = [
		Math.max(left.bounds[0], right.bounds[0]),
		Math.max(left.bounds[1], right.bounds[1]),
		Math.min(left.bounds[2], right.bounds[2]),
		Math.min(left.bounds[3], right.bounds[3]),
	];
	const operands: Float64Array[] = [];
	for (const piece of [left, right]) {
		const outline = outlineFor(piece);
		const trimmed = trimTo(outline, box) ?? outline.packed;
		if (trimmed[0] === 0) return [];
		operands.push(trimmed);
	}
	return unpackGeometry(clipPacked("intersection", ...operands));
};
