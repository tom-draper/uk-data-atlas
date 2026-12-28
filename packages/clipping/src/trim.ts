import type { PackedGeometry } from "./kernel.ts";

export type Box = readonly [
	west: number,
	south: number,
	east: number,
	north: number,
];

// Wider than any generalised boundary's edges, so no edge that bounds the
// result is cut where an operand is trimmed.
const TRIM_MARGIN_DEGREES = 0.01;

/** Where each polygon of a packed geometry lies, and its envelope. */
export type Outline = {
	packed: Float64Array;
	/** Where each polygon starts, then where the last ends. */
	starts: Uint32Array;
	/** Each polygon's west, south, east and north. */
	envelopes: Float64Array;
};

export const outlineOf = (packed: Float64Array): Outline => {
	const polygons = packed[0]!;
	const starts = new Uint32Array(polygons + 1);
	const envelopes = new Float64Array(polygons * 4);
	let cursor = 1;
	for (let p = 0; p < polygons; p++) {
		starts[p] = cursor;
		let west = Infinity;
		let south = Infinity;
		let east = -Infinity;
		let north = -Infinity;
		const rings = packed[cursor++]!;
		for (let r = 0; r < rings; r++) {
			const end = cursor + 1 + packed[cursor]! * 2;
			for (cursor++; cursor < end; cursor += 2) {
				const x = packed[cursor]!;
				const y = packed[cursor + 1]!;
				if (x < west) west = x;
				if (y < south) south = y;
				if (x > east) east = x;
				if (y > north) north = y;
			}
		}
		envelopes[p * 4] = west;
		envelopes[p * 4 + 1] = south;
		envelopes[p * 4 + 2] = east;
		envelopes[p * 4 + 3] = north;
	}
	starts[polygons] = cursor;
	return { packed, starts, envelopes };
};

let spare = new Float64Array(4096);
let clipped = new Float64Array(4096);

/**
 * Sutherland-Hodgman: cut the ring in `clipped` along one edge of a box, by
 * way of `spare`. Lengths are in doubles, two to a point.
 */
const cutRing = (
	length: number,
	axis: 0 | 1,
	boundary: number,
	keepBelow: boolean,
) => {
	if (length === 0) return 0;
	// A cut adds at most one point for each it reads.
	if (spare.length < length * 2) spare = new Float64Array(length * 3);
	const from = clipped;
	const to = spare;
	let written = 0;
	let previousX = from[length - 2]!;
	let previousY = from[length - 1]!;
	let previousValue = axis === 0 ? previousX : previousY;
	let previousInside = keepBelow
		? previousValue <= boundary
		: previousValue >= boundary;
	for (let i = 0; i < length; i += 2) {
		const x = from[i]!;
		const y = from[i + 1]!;
		const value = axis === 0 ? x : y;
		const inside = keepBelow ? value <= boundary : value >= boundary;
		if (inside !== previousInside) {
			const share = (boundary - previousValue) / (value - previousValue);
			to[written++] = previousX + (x - previousX) * share;
			to[written++] = previousY + (y - previousY) * share;
		}
		if (inside) {
			to[written++] = x;
			to[written++] = y;
		}
		previousX = x;
		previousY = y;
		previousValue = value;
		previousInside = inside;
	}
	clipped = to;
	spare = from;
	return written;
};

const MINIMUM_RING = 3 * 2;

/**
 * The part of a geometry near a box, or the geometry itself when it lies
 * wholly inside. Polygons that miss the box are left out and the rest are
 * cut a margin beyond it. A cut ring can run back along the box's edge,
 * enclosing nothing.
 */
export const trimTo = (
	{ packed, starts, envelopes }: Outline,
	[west, south, east, north]: Box,
): PackedGeometry | undefined => {
	const boxWest = west - TRIM_MARGIN_DEGREES;
	const boxSouth = south - TRIM_MARGIN_DEGREES;
	const boxEast = east + TRIM_MARGIN_DEGREES;
	const boxNorth = north + TRIM_MARGIN_DEGREES;
	const polygons = starts.length - 1;
	const parts: Float64Array[] = [];
	let length = 1;
	let trimmed = false;
	const keep = (part: Float64Array) => {
		parts.push(part);
		length += part.length;
	};
	for (let p = 0; p < polygons; p++) {
		const [pWest, pSouth, pEast, pNorth] = [
			envelopes[p * 4]!,
			envelopes[p * 4 + 1]!,
			envelopes[p * 4 + 2]!,
			envelopes[p * 4 + 3]!,
		];
		if (pWest > east || pEast < west || pSouth > north || pNorth < south) {
			trimmed = true;
			continue;
		}
		if (
			pWest >= boxWest &&
			pSouth >= boxSouth &&
			pEast <= boxEast &&
			pNorth <= boxNorth
		) {
			keep(packed.subarray(starts[p]!, starts[p + 1]!));
			continue;
		}
		trimmed = true;
		let cursor = starts[p]!;
		const rings = packed[cursor++]!;
		const kept: Float64Array[] = [];
		let keptLength = 1;
		for (let r = 0; r < rings; r++) {
			let size = packed[cursor++]! * 2;
			if (clipped.length < size)
				clipped = new Float64Array(size + (size >> 1));
			for (let i = 0; i < size; i++) clipped[i] = packed[cursor++]!;
			size = cutRing(size, 0, boxWest, false);
			size = cutRing(size, 0, boxEast, true);
			size = cutRing(size, 1, boxSouth, false);
			size = cutRing(size, 1, boxNorth, true);
			if (size >= MINIMUM_RING) {
				const ring = new Float64Array(size + 1);
				ring[0] = size / 2;
				for (let i = 0; i < size; i++) ring[i + 1] = clipped[i]!;
				kept.push(ring);
				keptLength += ring.length;
			} else if (r === 0) break;
		}
		if (kept.length === 0) continue;
		const polygon = new Float64Array(keptLength);
		polygon[0] = kept.length;
		let at = 1;
		for (const ring of kept) {
			polygon.set(ring, at);
			at += ring.length;
		}
		keep(polygon);
	}
	if (!trimmed) return undefined;
	const nearby = new Float64Array(length);
	nearby[0] = parts.length;
	let at = 1;
	for (const part of parts) {
		nearby.set(part, at);
		at += part.length;
	}
	return nearby;
};

export const envelopeOf = ({ envelopes }: Outline): Box => {
	let west = Infinity;
	let south = Infinity;
	let east = -Infinity;
	let north = -Infinity;
	for (let i = 0; i < envelopes.length; i += 4) {
		west = Math.min(west, envelopes[i]!);
		south = Math.min(south, envelopes[i + 1]!);
		east = Math.max(east, envelopes[i + 2]!);
		north = Math.max(north, envelopes[i + 3]!);
	}
	return [west, south, east, north];
};

/** The box two envelopes share, or undefined when they are apart. */
export const sharedBox = (left: Box, right: Box): Box | undefined => {
	const west = Math.max(left[0], right[0]);
	const south = Math.max(left[1], right[1]);
	const east = Math.min(left[2], right[2]);
	const north = Math.min(left[3], right[3]);
	return west > east || south > north
		? undefined
		: [west, south, east, north];
};
