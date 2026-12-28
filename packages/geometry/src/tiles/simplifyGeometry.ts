import type { Pair, Polygon } from "@uk-data-atlas/geography";
import { polygonAreaM2, projectEqualArea } from "./equalAreaProjection.ts";
import type { GeoJsonGeometry } from "./types.ts";
import { MinHeap } from "./minHeap.ts";

/**
 * Named generalisation tiers, each the side in metres of the smallest square
 * of detail kept. A tier's real threshold is that square's area, because the
 * rule below discards a vertex by how much area it contributes, not by how far
 * it lies from a line.
 *
 * The distinction matters at the ends: a spike survives between close
 * neighbours and goes between distant ones, since the same deviation spans a
 * larger triangle the further apart its neighbours sit. So a tier bounds the
 * size of feature dropped, and is not a promise that no vertex moves further
 * than its tolerance.
 */
export const GEOMETRY_TIERS = {
	full: 0,
	high: 10,
	medium: 100,
	low: 1000,
} as const;

export type GeometryTier = keyof typeof GEOMETRY_TIERS;

export const isGeometryTier = (value: string): value is GeometryTier =>
	Object.prototype.hasOwnProperty.call(GEOMETRY_TIERS, value);

/**
 * Tiers drawn only into map tiles, never published as downloads or offered to
 * the API. At zooms 6 and 7 a screen pixel covers 370 to 730 metres, so the
 * `medium` tier carries detail no pixel can show, while `low` visibly cuts
 * corners. A tier between them keeps those tiles small without either cost.
 */
export const TILE_ONLY_TIERS = {
	"medium-low": 300,
} as const;

export type TileTier = GeometryTier | keyof typeof TILE_ONLY_TIERS;

/** Every tier a tile can be drawn from, with its tolerance in metres. */
export const TILE_TIERS: Readonly<Record<TileTier, number>> = {
	...GEOMETRY_TIERS,
	...TILE_ONLY_TIERS,
};

export const isTileTier = (value: string): value is TileTier =>
	Object.prototype.hasOwnProperty.call(TILE_TIERS, value);

export type SimplifyResult = {
	geometry: GeoJsonGeometry;
	tier: GeometryTier;
	toleranceM: number;
	/** The tier's actual threshold: a vertex goes if its triangle is smaller. */
	minEffectiveAreaM2: number;
	verticesBefore: number;
	verticesAfter: number;
	partsBefore: number;
	partsAfter: number;
};

export const triangleAreaM2 = (a: Pair, b: Pair, c: Pair) =>
	Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;

/**
 * Visvalingam-Whyatt over one line: repeatedly drop the vertex whose triangle
 * with its two neighbours is smallest, until the smallest remaining exceeds
 * the threshold. Removing a point redraws its neighbours' triangles, so their
 * areas are recomputed and pushed again; a stale entry is recognised on pop by
 * no longer matching the area currently recorded for that vertex.
 *
 * Areas are taken in the equal-area projection, so the threshold is in real
 * square metres wherever in the country the line lies.
 *
 * A closed line lists each vertex once and never falls below a triangle. An
 * open one keeps both ends, which are never measured or offered.
 *
 * Returns the threshold each vertex must exceed to be removed, for queries
 * up to maxThresholdM2. Unremoved vertices have Infinity. A newly drawn
 * triangle can be smaller than the one just removed, so its importance is
 * the largest area removed so far. Filtering with importance < threshold reproduces stopping
 * the original removal sequence at that threshold.
 */
export const vertexImportance = (
	points: Pair[],
	closed: boolean,
	maxThresholdM2: number,
): Float64Array => {
	const count = points.length;
	const floor = closed ? 3 : 2;
	const importance = new Float64Array(count).fill(Infinity);
	if (count <= floor || maxThresholdM2 <= 0) return importance;
	const projected = points.map(projectEqualArea);
	const previous = new Int32Array(count);
	const next = new Int32Array(count);
	const area = new Float64Array(count);
	for (let i = 0; i < count; i += 1) {
		previous[i] = (i - 1 + count) % count;
		next[i] = (i + 1) % count;
	}
	const areaAt = (i: number) =>
		triangleAreaM2(
			projected[previous[i]!]!,
			projected[i]!,
			projected[next[i]!]!,
		);
	const movable = (i: number) => closed || (i !== 0 && i !== count - 1);
	for (let i = 0; i < count; i += 1)
		area[i] = movable(i) ? areaAt(i) : Infinity;

	// Entries are [area, vertex], smallest area first.
	const heap = new MinHeap();
	for (let i = 0; i < count; i += 1) if (movable(i)) heap.push([area[i]!, i]);

	let remaining = count;
	let barrier = 0;
	while (heap.size > 0 && remaining > floor) {
		const [entryArea, vertex] = heap.pop();
		// Stale: this vertex has gone, or its triangle has since been redrawn.
		if (importance[vertex] !== Infinity || entryArea !== area[vertex])
			continue;
		if (entryArea >= maxThresholdM2) break;
		barrier = Math.max(barrier, entryArea);
		importance[vertex] = barrier;
		remaining -= 1;
		const before = previous[vertex]!;
		const after = next[vertex]!;
		next[before] = after;
		previous[after] = before;
		for (const neighbour of [before, after]) {
			if (importance[neighbour] !== Infinity || !movable(neighbour))
				continue;
			area[neighbour] = areaAt(neighbour);
			heap.push([area[neighbour]!, neighbour]);
		}
	}
	return importance;
};

/** One ring generalised; it never falls below a closed triangle. */
const simplifyRing = (ring: Pair[], thresholdM2: number): Pair[] => {
	const isClosed =
		ring.length > 3 &&
		ring[0]![0] === ring[ring.length - 1]![0] &&
		ring[0]![1] === ring[ring.length - 1]![1];
	const points = isClosed ? ring.slice(0, -1) : ring.slice();
	if (points.length <= 3) return ring;

	const importance = vertexImportance(points, true, thresholdM2);
	const kept = points.filter((_, i) => importance[i]! >= thresholdM2);
	return isClosed ? [...kept, kept[0]!] : kept;
};

const simplifyPolygon = (
	polygon: Polygon,
	thresholdM2: number,
): Polygon | undefined => {
	const [outer, ...holes] = polygon;
	if (!outer) return undefined;
	// A part smaller than the detail being discarded is itself that detail:
	// an islet below the threshold goes, rather than surviving as a triangle.
	if (thresholdM2 > 0 && polygonAreaM2([outer]) < thresholdM2)
		return undefined;
	const simplifiedOuter = simplifyRing(outer, thresholdM2);
	if (simplifiedOuter.length < 4) return undefined;
	const simplifiedHoles = holes.flatMap((hole) => {
		if (thresholdM2 > 0 && polygonAreaM2([hole]) < thresholdM2) return [];
		const simplified = simplifyRing(hole, thresholdM2);
		return simplified.length < 4 ? [] : [simplified];
	});
	return [simplifiedOuter, ...simplifiedHoles];
};

export const countVertices = (geometry: GeoJsonGeometry): number => {
	if (geometry.type === "GeometryCollection")
		return (geometry.geometries ?? []).reduce(
			(total, part) => total + countVertices(part),
			0,
		);
	const walk = (value: unknown): number =>
		Array.isArray(value)
			? typeof value[0] === "number"
				? 1
				: value.reduce<number>((total, item) => total + walk(item), 0)
			: 0;
	return walk(geometry.coordinates);
};

const countParts = (geometry: GeoJsonGeometry): number => {
	if (geometry.type === "GeometryCollection")
		return (geometry.geometries ?? []).reduce(
			(total, part) => total + countParts(part),
			0,
		);
	if (geometry.type === "Polygon") return 1;
	if (geometry.type === "MultiPolygon")
		return (geometry.coordinates as unknown[]).length;
	return 0;
};

const asPolygons = (geometry: GeoJsonGeometry): Polygon[] | undefined => {
	const rings =
		geometry.type === "Polygon"
			? [geometry.coordinates]
			: geometry.type === "MultiPolygon"
				? geometry.coordinates
				: undefined;
	if (!Array.isArray(rings)) return undefined;
	return (rings as number[][][][]).map((polygon) =>
		polygon.map((ring) => ring.map(([x, y]) => [x, y] as Pair)),
	);
};

const simplifyGeometryTo = (
	geometry: GeoJsonGeometry,
	thresholdM2: number,
): GeoJsonGeometry | undefined => {
	if (geometry.type === "GeometryCollection") {
		const parts = (geometry.geometries ?? []).flatMap((part) => {
			const simplified = simplifyGeometryTo(part, thresholdM2);
			return simplified ? [simplified] : [];
		});
		return parts.length === 0
			? undefined
			: { type: "GeometryCollection", geometries: parts };
	}
	const polygons = asPolygons(geometry);
	// Anything that is not a polygon, such as a point source, is left alone.
	if (!polygons) return geometry;
	const simplified = polygons.flatMap((polygon) => {
		const result = simplifyPolygon(polygon, thresholdM2);
		return result ? [result] : [];
	});
	if (simplified.length === 0) return undefined;
	return geometry.type === "Polygon" && simplified.length === 1
		? { type: "Polygon", coordinates: simplified[0]! }
		: { type: "MultiPolygon", coordinates: simplified };
};

/**
 * The geometry generalised to a named tier, with what that cost.
 *
 * Each area is simplified on its own, from its own vertices. Neighbours are
 * not simplified together, so above `full` a shared border can be drawn
 * slightly differently on each side of it, by up to the tier's tolerance.
 * That is invisible on one area and matters when several are drawn together.
 *
 * Returns undefined only when every part of the geometry falls below the
 * tier's threshold, which a caller should read as "too small to draw at this
 * tier" rather than as missing geometry.
 */
export const simplifyGeometry = (
	geometry: GeoJsonGeometry,
	tier: GeometryTier,
): SimplifyResult | undefined => {
	const toleranceM = GEOMETRY_TIERS[tier];
	const verticesBefore = countVertices(geometry);
	const partsBefore = countParts(geometry);
	if (toleranceM === 0) {
		return {
			geometry,
			tier,
			toleranceM,
			minEffectiveAreaM2: 0,
			verticesBefore,
			verticesAfter: verticesBefore,
			partsBefore,
			partsAfter: partsBefore,
		};
	}
	const simplified = simplifyGeometryTo(geometry, toleranceM * toleranceM);
	if (!simplified) return undefined;
	return {
		geometry: simplified,
		tier,
		toleranceM,
		minEffectiveAreaM2: toleranceM * toleranceM,
		verticesBefore,
		verticesAfter: countVertices(simplified),
		partsBefore,
		partsAfter: countParts(simplified),
	};
};

/**
 * Sent with any geometry that was generalised, so the drawing a caller holds
 * carries the terms it was made on. The second half is the one that bites:
 * areas are simplified one at a time, so two neighbours drawn together at the
 * same tier need not agree along the border they share.
 */
export const GENERALISATION_METHOD = {
	rule: "Visvalingam-Whyatt. The vertex whose triangle with its two neighbours is smallest is dropped, repeatedly, until the smallest remaining triangle exceeds the tier's threshold. Triangles are measured in the EPSG:6933 equal-area projection, so the threshold is real square metres anywhere in the country.",
	threshold:
		"A tier is the side of the smallest square of detail kept, and its threshold is that square's area. It bounds the size of feature dropped. It is not a promise that no vertex moves further than the tolerance: the same deviation spans a larger triangle the further apart its neighbours are.",
	parts: "A part or hole whose own area falls below the threshold is dropped whole, rather than surviving as a triangle. An area keeps its geometry type, so a MultiPolygon reduced to one part is still a MultiPolygon.",
	sharedBorders:
		"Each area is generalised alone, from its own vertices. Above the full tier, neighbours drawn together may disagree along a shared border. Ask for the full tier where borders must meet exactly.",
} as const;
