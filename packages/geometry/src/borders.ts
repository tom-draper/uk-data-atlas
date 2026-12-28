import type { Pair } from "@uk-data-atlas/geography";
import { edgeLengthM } from "./tiles/index.ts";
import type { GeoJsonGeometry } from "@uk-data-atlas/geography";
import type { Coordinate, PackedGeometry } from "@uk-data-atlas/geography";

/**
 * How two areas meet. `edge` is a shared boundary with length; `point` is a
 * corner meeting a corner and nothing more, which is the case a caller usually
 * wants excluded: four areas meeting at a crossroads are not four neighbours
 * of each other in any sense useful for comparison or for colouring a map.
 */
export type Touch = "edge" | "point";

export type Neighbour = {
	code: string;
	touch: Touch;
	sharedBorderM: number;
	sharedEdges: number;
	sharedVertices: number;
};

/**
 * The boundary of one area, keyed for exact comparison with another's.
 *
 * Adjacent areas in one published release are drawn from the same vertices, so
 * a shared border is the same coordinates on both sides and matches exactly.
 * That is what makes this a measurement rather than a tolerance: no distance
 * threshold decides who is a neighbour.
 */
export type BorderIndex = {
	edges: Map<string, number>;
	vertices: Set<string>;
	/** West, south, east and north of the vertices, if there are any. */
	bounds?: [number, number, number, number];
};

const vertexKey = ([longitude, latitude]: Coordinate) =>
	`${longitude},${latitude}`;

const ringsOf = (geometry: GeoJsonGeometry): Coordinate[][] => {
	if (geometry.type === "GeometryCollection")
		return (geometry.geometries ?? []).flatMap(ringsOf);
	const polygons =
		geometry.type === "Polygon"
			? [geometry.coordinates]
			: geometry.type === "MultiPolygon"
				? geometry.coordinates
				: [];
	return (Array.isArray(polygons) ? polygons : []).flatMap((polygon) =>
		(Array.isArray(polygon) ? polygon : []).flatMap((ring) =>
			Array.isArray(ring) ? [ring as Coordinate[]] : [],
		),
	);
};

/** Every edge and vertex of an area's boundary, with each edge's length. */
export const borderIndex = (geometry: GeoJsonGeometry): BorderIndex => {
	const edges = new Map<string, number>();
	const vertices = new Set<string>();
	let bounds: BorderIndex["bounds"];
	for (const ring of ringsOf(geometry)) {
		// Each vertex is keyed once. It ends one edge and starts the next, so
		// the key of the vertex just passed is the next edge's start.
		const last = ring.length - 1;
		let startKey = Array.isArray(ring[last]) ? vertexKey(ring[last]!) : "";
		for (let i = 0, j = last; i < ring.length; j = i++) {
			const start = ring[j]!;
			const end = ring[i]!;
			const fromKey = startKey;
			startKey = Array.isArray(end) ? vertexKey(end) : "";
			if (!Array.isArray(start) || !Array.isArray(end)) continue;
			vertices.add(fromKey);
			if (bounds) {
				bounds[0] = Math.min(bounds[0], start[0]);
				bounds[1] = Math.min(bounds[1], start[1]);
				bounds[2] = Math.max(bounds[2], start[0]);
				bounds[3] = Math.max(bounds[3], start[1]);
			} else bounds = [start[0], start[1], start[0], start[1]];
			// A closed ring repeats its first point, and the wrap-around pairs
			// that repeat with the original. Left in, that zero-length edge
			// would key on a single vertex, and two areas meeting at nothing
			// but that vertex would read as sharing a border.
			if (fromKey === startKey) continue;
			const key =
				fromKey < startKey
					? `${fromKey}|${startKey}`
					: `${startKey}|${fromKey}`;
			if (!edges.has(key))
				edges.set(key, edgeLengthM(start as Pair, end as Pair));
		}
	}
	return { edges, vertices, bounds };
};

/**
 * How one area's boundary meets another's. Returns undefined when they do not
 * meet at all, so a caller can tell "not a neighbour" from "a neighbour with
 * nothing in common", which cannot happen.
 *
 * An edge counted once on each side is one shared border, so length is summed
 * over the distinct shared edges rather than over both areas' copies of them.
 */
export const sharedBorder = (
	target: BorderIndex,
	other: BorderIndex,
): Omit<Neighbour, "code"> | undefined => {
	let sharedEdges = 0;
	let sharedBorderM = 0;
	// Walk the smaller of the two, since the answer is symmetric.
	const [small, large] =
		other.edges.size < target.edges.size
			? [other.edges, target.edges]
			: [target.edges, other.edges];
	for (const [key, length] of small) {
		if (!large.has(key)) continue;
		sharedEdges += 1;
		sharedBorderM += length;
	}
	let sharedVertices = 0;
	const [smallVertices, largeVertices] =
		other.vertices.size < target.vertices.size
			? [other.vertices, target.vertices]
			: [target.vertices, other.vertices];
	for (const key of smallVertices) {
		if (largeVertices.has(key)) sharedVertices += 1;
	}
	if (sharedVertices === 0) return undefined;
	return {
		touch: sharedEdges > 0 ? "edge" : "point",
		sharedBorderM,
		sharedEdges,
		sharedVertices,
	};
};

/**
 * The same answer as `sharedBorder(target, borderIndex(geometry))`, without
 * indexing `geometry`. A neighbour is usually far larger than the stretch it
 * shares with the target, and only a vertex inside the target's bounds can be
 * one of the target's, so the rest are passed over with a comparison rather
 * than keyed and stored. Each shared edge takes its length from the target,
 * where it was already measured.
 */
export const sharedBorderWith = (
	target: BorderIndex,
	geometry: GeoJsonGeometry | PackedGeometry,
): Omit<Neighbour, "code"> | undefined => {
	if (!target.bounds) return undefined;
	const [west, south, east, north] = target.bounds;
	const inside = (longitude: number, latitude: number) =>
		longitude >= west &&
		longitude <= east &&
		latitude >= south &&
		latitude <= north;
	const sharedVertexKeys = new Set<string>();
	const sharedEdgeKeys = new Set<string>();
	let sharedBorderM = 0;

	const match = (from: string, longitude: number, latitude: number) => {
		if (!target.vertices.has(from)) return undefined;
		sharedVertexKeys.add(from);
		if (!inside(longitude, latitude)) return undefined;
		const to = `${longitude},${latitude}`;
		if (from !== to) {
			const key = from < to ? `${from}|${to}` : `${to}|${from}`;
			const length = target.edges.get(key);
			if (length !== undefined && !sharedEdgeKeys.has(key)) {
				sharedEdgeKeys.add(key);
				sharedBorderM += length;
			}
		}
		return to;
	};

	const scan = (part: GeoJsonGeometry | PackedGeometry): void => {
		if ("kind" in part) {
			if (part.kind === "raw") return scan(part.geometry);
			if (part.kind === "collection") {
				for (const member of part.geometries) scan(member);
				return;
			}
			if (part.type !== "Polygon" && part.type !== "MultiPolygon") return;
			const { positions, stride, counts } = part;
			if (stride < 2) return;
			let first = 0;
			for (const count of counts[counts.length - 1]!) {
				const limit = first + count * stride;
				let carried: string | undefined;
				for (
					let end = first, start = limit - stride;
					end < limit;
					start = end, end += stride
				) {
					const known = carried;
					carried = undefined;
					const longitude = positions[start]!;
					const latitude = positions[start + 1]!;
					if (!inside(longitude, latitude)) continue;
					carried = match(
						known ?? `${longitude},${latitude}`,
						positions[end]!,
						positions[end + 1]!,
					);
				}
				first = limit;
			}
			return;
		}
		for (const ring of ringsOf(part)) {
			let carried: string | undefined;
			for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
				const start = ring[j]!;
				const end = ring[i]!;
				const known = carried;
				carried = undefined;
				if (!Array.isArray(start) || !Array.isArray(end)) continue;
				if (!inside(start[0], start[1])) continue;
				carried = match(known ?? vertexKey(start), end[0], end[1]);
			}
		}
	};

	// Visit rings and their wrap-around edges in the original order so that
	// the sum uses the same target edge lengths and floating-point additions.
	scan(geometry);
	if (sharedVertexKeys.size === 0) return undefined;
	return {
		touch: sharedEdgeKeys.size > 0 ? "edge" : "point",
		sharedBorderM,
		sharedEdges: sharedEdgeKeys.size,
		sharedVertices: sharedVertexKeys.size,
	};
};
