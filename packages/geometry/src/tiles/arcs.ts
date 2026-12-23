import type { Coordinate } from "./types.ts";
import type { GeoJsonGeometry } from "./types.ts";

/**
 * A boundary release decomposed into shared arcs, so a border between two
 * areas exists once rather than twice.
 *
 * Generalising an area on its own redraws every border it has, including the
 * ones its neighbours also draw, and the two sides then disagree by up to the
 * tolerance. Simplifying an arc instead changes both areas that reference it
 * by exactly the same amount, so a shared border stays shared however far it
 * is generalised. That is a property of the decomposition, not of the
 * tolerance, which is what makes it testable.
 *
 * This works because adjacent areas in one published release are drawn from
 * the same vertices, the same fact `areaNeighbours` relies on to measure a
 * shared border without a distance threshold. No coordinate is snapped or
 * rounded here; arcs are found by exact equality or not at all.
 */

/** A ring's use of one arc, reversed when the ring runs against its stored direction. */
export type ArcRef = { arc: number; reversed: boolean };

/** One polygon: its outer ring first, then any holes. Each ring is a list of arcs. */
export type PolygonArcs = ArcRef[][];

export type Topology = {
	/**
	 * Every distinct arc, as coordinates. An arc that divides two areas runs
	 * between the junctions at its ends; an arc no junction divides, such as
	 * an island's coast, is the whole ring and is stored without repeating its
	 * first coordinate.
	 */
	arcs: Coordinate[][];
	/** True where the arc is a whole ring rather than a run between junctions. */
	closed: boolean[];
	/** Each area's polygons, by area code. */
	areas: Map<string, PolygonArcs[]>;
	/**
	 * Distinct edges found on more than two areas. A coverage should have none:
	 * an edge belongs to one area on each side of it. They are counted rather
	 * than refused here, so the caller decides whether the release is fit to tile.
	 * Each is an arc of its own, shared by every area on it.
	 */
	overlappingEdges: number;
	/** Sorted codes of every area owning an over-shared edge. */
	overlappingAreaCodes: string[];
};

/** Vertices are numbered, and edges held by their two numbers; this bounds how many. */
const EDGE_SHIFT = 2 ** 24;

/**
 * Distinct coordinates, numbered in the order they are first seen. A release
 * has millions, and as arrays found through a Map they took most of the memory
 * a decomposition needs, so both the coordinates and the table are typed arrays.
 */
class VertexNumbers {
	length = 0;
	private positions = new Float64Array(2 ** 12);
	/** Vertex number plus one, open-addressed; zero is an empty slot. */
	private slots = new Int32Array(2 ** 12);
	private readonly value = new Float64Array(2);
	private readonly bits = new Int32Array(this.value.buffer);

	private slotOf(longitude: number, latitude: number) {
		// Adding zero gives negative zero the bits of zero, which it equals.
		this.value[0] = longitude + 0;
		this.value[1] = latitude + 0;
		const { bits } = this;
		let hash = Math.imul(bits[0]!, 0x9e3779b1) ^ bits[1]!;
		hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca77) ^ bits[2]!;
		hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35) ^ bits[3]!;
		hash = Math.imul(hash ^ (hash >>> 16), 0x9e3779b1);
		return (hash ^ (hash >>> 15)) & (this.slots.length - 1);
	}

	idOf(longitude: number, latitude: number) {
		let slot = this.slotOf(longitude, latitude);
		for (;;) {
			const id = this.slots[slot]! - 1;
			if (id === -1) break;
			if (
				this.positions[id * 2] === longitude &&
				this.positions[id * 2 + 1] === latitude
			)
				return id;
			slot = (slot + 1) & (this.slots.length - 1);
		}
		const id = this.length;
		this.length += 1;
		this.slots[slot] = id + 1;
		if (id * 2 === this.positions.length) {
			const grown = new Float64Array(this.positions.length * 2);
			grown.set(this.positions);
			this.positions = grown;
		}
		this.positions[id * 2] = longitude;
		this.positions[id * 2 + 1] = latitude;
		if (this.length * 2 > this.slots.length) this.growIndex();
		return id;
	}

	private growIndex() {
		this.slots = new Int32Array(this.slots.length * 2);
		for (let id = 0; id < this.length; id += 1) {
			let slot = this.slotOf(
				this.positions[id * 2]!,
				this.positions[id * 2 + 1]!,
			);
			while (this.slots[slot] !== 0)
				slot = (slot + 1) & (this.slots.length - 1);
			this.slots[slot] = id + 1;
		}
	}

	coordinate(id: number): Coordinate {
		return [this.positions[id * 2]!, this.positions[id * 2 + 1]!];
	}

	/** Frees the table once every coordinate is numbered. */
	dropIndex() {
		this.slots = new Int32Array(0);
	}
}

/** The arc keys order vertex numbers as their decimal strings. */
const reverseSortsFirst = (vertices: number[], start: number) => {
	for (let end = vertices.length - 1; start < end; start += 1, end -= 1) {
		const left = vertices[start]!;
		const right = vertices[end]!;
		if (left !== right) return String(right) < String(left);
	}
	return false;
};

const polygonsOf = (geometry: GeoJsonGeometry): Coordinate[][][] => {
	if (geometry.type === "GeometryCollection")
		return (geometry.geometries ?? []).flatMap(polygonsOf);
	const polygons =
		geometry.type === "Polygon"
			? [geometry.coordinates]
			: geometry.type === "MultiPolygon"
				? geometry.coordinates
				: [];
	if (!Array.isArray(polygons)) return [];
	return polygons.flatMap((polygon) =>
		Array.isArray(polygon)
			? [
					polygon.flatMap((ring) =>
						Array.isArray(ring) ? [ring as Coordinate[]] : [],
					),
				]
			: [],
	);
};

/**
 * Split a boundary release into arcs.
 *
 * A vertex ends an arc when the boundary cannot continue through it
 * unambiguously: either more or fewer than two edges meet there, or the edges
 * that meet there do not separate the same pair of areas. The second case is
 * the one that matters — it is exactly the point where a border between two
 * areas becomes a border between two others, and an arc that ran through it
 * would belong to neither pair.
 */
export const decomposeArcs = (
	areas: Iterable<readonly [string, GeoJsonGeometry]>,
	checkOverlap?: (count: number, areaCodes: readonly string[]) => void,
): Topology => {
	const vertices = new VertexNumbers();

	// Rings as vertex numbers, without the repeated closing coordinate, so a
	// ring is a plain cycle from here on.
	// Areas are read one at a time and only their distinct vertices are kept,
	// so a whole release's GeoJSON need never be held at once.
	const codes: string[] = [];
	const ringsByArea: number[][][][] = [];
	for (const [code, geometry] of areas) {
		codes.push(code);
		ringsByArea.push(
			polygonsOf(geometry).map((polygon) =>
				polygon.map((ring) => {
					const ids = ring.map(([longitude, latitude]) =>
						vertices.idOf(longitude, latitude),
					);
					while (ids.length > 1 && ids[0] === ids[ids.length - 1]!)
						ids.pop();
					return ids;
				}),
			),
		);
	}
	if (vertices.length >= EDGE_SHIFT)
		throw new Error(
			`A release of ${vertices.length} distinct vertices is too large to decompose; the limit is ${EDGE_SHIFT}.`,
		);

	// Both indexes are large; their lifetimes must not overlap.
	vertices.dropIndex();
	// Edges live in typed arrays, found through an open-addressed table of
	// their numbers. A release has more than a million edges, and a Map of
	// them costs several times the arrays.
	let ringPositions = 0;
	for (const polygons of ringsByArea)
		for (const polygon of polygons)
			for (const ring of polygon) ringPositions += ring.length;
	let slots = 1;
	while (slots < ringPositions * 2) slots *= 2;
	const slotMask = slots - 1;
	let edgeSlots = new Int32Array(slots);
	const edgeStart = new Int32Array(ringPositions);
	const edgeEnd = new Int32Array(ringPositions);
	const firstOwner = new Int32Array(ringPositions);
	const secondOwner = new Int32Array(ringPositions);
	let edgeCount = 0;
	const overlappingEdges = new Set<number>();
	const overlappingAreaCodes = new Set<string>();
	for (const [area, polygons] of ringsByArea.entries()) {
		for (const polygon of polygons) {
			for (const ring of polygon) {
				for (let i = 0; i < ring.length; i += 1) {
					const from = ring[i]!;
					const to = ring[(i + 1) % ring.length]!;
					if (from === to) continue;
					const low = Math.min(from, to);
					const high = Math.max(from, to);
					let slot =
						(Math.imul(low, 0x9e3779b1) ^
							Math.imul(high, 0x85ebca77)) &
						slotMask;
					let edge = -1;
					for (;;) {
						const held = edgeSlots[slot]! - 1;
						if (held === -1) break;
						if (edgeStart[held] === low && edgeEnd[held] === high) {
							edge = held;
							break;
						}
						slot = (slot + 1) & slotMask;
					}
					if (edge === -1) {
						edge = edgeCount;
						edgeCount += 1;
						edgeSlots[slot] = edge + 1;
						edgeStart[edge] = low;
						edgeEnd[edge] = high;
						firstOwner[edge] = area;
						secondOwner[edge] = -1;
						continue;
					}
					if (firstOwner[edge] === area || secondOwner[edge] === area)
						continue;
					if (secondOwner[edge] === -1) secondOwner[edge] = area;
					else {
						overlappingEdges.add(edge);
						overlappingAreaCodes.add(codes[firstOwner[edge]!]!);
						overlappingAreaCodes.add(codes[secondOwner[edge]!]!);
						overlappingAreaCodes.add(codes[area]!);
					}
				}
			}
		}
	}

	const overlapCodes = [...overlappingAreaCodes].sort();
	if (codes.length > 0) checkOverlap?.(overlappingEdges.size, overlapCodes);
	edgeSlots = new Int32Array(0);

	// Which pair of areas an edge separates, as one number, and then whether
	// every edge at a vertex separates the same pair.
	const degree = new Int32Array(vertices.length);
	const separates = new Float64Array(vertices.length).fill(-1);
	const mixed = new Uint8Array(vertices.length);
	const recordEdge = (vertex: number, pair: number) => {
		degree[vertex] += 1;
		if (separates[vertex] === -1) separates[vertex] = pair;
		else if (separates[vertex] !== pair) mixed[vertex] = 1;
	};
	for (let edge = 0; edge < edgeCount; edge += 1) {
		const pair =
			firstOwner[edge]! * (codes.length + 1) + secondOwner[edge]!;
		recordEdge(edgeStart[edge]!, pair);
		recordEdge(edgeEnd[edge]!, pair);
	}
	// An edge on more than two areas does not separate one pair, so it is an
	// arc of its own, ending where it does, and every area on it shares it.
	for (const edge of overlappingEdges) {
		mixed[edgeStart[edge]!] = 1;
		mixed[edgeEnd[edge]!] = 1;
	}
	const isJunction = (vertex: number) =>
		degree[vertex] !== 2 || mixed[vertex] === 1;

	const arcs: Coordinate[][] = [];
	const closed: boolean[] = [];
	const arcIds = new Map<string, number>();
	const store = (sequence: number[], isClosed: boolean) => {
		const key = sequence.join(",");
		let id = arcIds.get(key);
		if (id === undefined) {
			id = arcs.length;
			arcs.push(sequence.map((vertex) => vertices.coordinate(vertex)));
			closed.push(isClosed);
			arcIds.set(key, id);
		}
		return id;
	};

	/** An arc between two junctions, stored in whichever direction sorts first. */
	const openArc = (sequence: number[]): ArcRef => {
		const reversed = reverseSortsFirst(sequence, 0);
		if (reversed) sequence.reverse();
		return { arc: store(sequence, false), reversed };
	};

	/**
	 * A ring no junction divides, such as an island or a hole that is exactly
	 * one other area. Two areas can reach it from different coordinates and in
	 * either direction, so it is keyed from its lowest-numbered vertex. A ring
	 * is the same ring whichever of its points is written first, so only the
	 * direction is recorded.
	 */
	const closedArc = (ring: number[]): ArcRef => {
		let lowest = 0;
		for (let i = 1; i < ring.length; i += 1)
			if (ring[i]! < ring[lowest]!) lowest = i;
		const sequence = ring.slice(lowest).concat(ring.slice(0, lowest));
		const reversed = reverseSortsFirst(sequence, 1);
		if (reversed)
			for (
				let left = 1, right = sequence.length - 1;
				left < right;
				left += 1, right -= 1
			) {
				const vertex = sequence[left]!;
				sequence[left] = sequence[right]!;
				sequence[right] = vertex;
			}
		return { arc: store(sequence, true), reversed };
	};

	const ringArcs = (ring: number[]): ArcRef[] => {
		if (ring.length === 0) return [];
		const junctions: number[] = [];
		for (let index = 0; index < ring.length; index += 1)
			if (isJunction(ring[index]!)) junctions.push(index);
		if (junctions.length === 0) return [closedArc(ring)];
		return junctions.map((start, index) => {
			const end = junctions[(index + 1) % junctions.length]!;
			const sequence = [ring[start]!];
			let at = start;
			do {
				at = (at + 1) % ring.length;
				sequence.push(ring[at]!);
			} while (at !== end);
			return openArc(sequence);
		});
	};

	return {
		arcs,
		closed,
		areas: new Map(
			codes.map((code, area) => {
				const polygons = ringsByArea[area]!;
				// The arcs replace an area's vertex numbers, so the two are
				// never both held for the whole release.
				ringsByArea[area] = [];
				return [code, polygons.map((polygon) => polygon.map(ringArcs))];
			}),
		),
		overlappingEdges: overlappingEdges.size,
		overlappingAreaCodes: overlapCodes,
	};
};

/** Put a ring back together from its arcs, closing it as GeoJSON requires. */
export const rebuildRing = (
	refs: ArcRef[],
	arcs: Coordinate[][],
): Coordinate[] => {
	const ring: Coordinate[] = [];
	for (const { arc, reversed } of refs) {
		const stored = arcs[arc]!;
		// Consecutive arcs meet at a junction that both of them carry.
		const skip = ring.length === 0 ? 0 : 1;
		if (reversed) {
			for (let i = stored.length - 1 - skip; i >= 0; i -= 1)
				ring.push(stored[i]!);
		} else {
			for (let i = skip; i < stored.length; i += 1) ring.push(stored[i]!);
		}
	}
	const first = ring[0];
	const last = ring[ring.length - 1];
	if (first && last && (first[0] !== last[0] || first[1] !== last[1]))
		ring.push(first);
	return ring;
};

/**
 * One area rebuilt from the given arcs, which may have been generalised, or
 * undefined where none of its rings encloses anything.
 */
export const rebuildArea = (
	polygons: PolygonArcs[],
	arcs: Coordinate[][],
): GeoJsonGeometry | undefined => {
	const rebuilt = polygons.flatMap((polygon) => {
		const rings = polygon
			.map((ring) => rebuildRing(ring, arcs))
			// A ring needs three distinct corners and a repeat of the first to
			// enclose anything.
			.filter((ring) => ring.length >= 4);
		return rings.length === 0 ? [] : [rings];
	});
	if (rebuilt.length === 0) return undefined;
	return rebuilt.length === 1
		? { type: "Polygon", coordinates: rebuilt[0]! }
		: { type: "MultiPolygon", coordinates: rebuilt };
};

/** Every area rebuilt from the given arcs. */
export const rebuildAreas = (
	topology: Topology,
	arcs: Coordinate[][],
): Map<string, GeoJsonGeometry> => {
	const areas = new Map<string, GeoJsonGeometry>();
	for (const [code, polygons] of topology.areas) {
		const area = rebuildArea(polygons, arcs);
		if (area) areas.set(code, area);
	}
	return areas;
};
