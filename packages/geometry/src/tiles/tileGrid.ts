import type { Coordinate } from "./types.ts";
import { TILE_EXTENT } from "./vectorTile.ts";

/**
 * Where a boundary falls on the Web Mercator tile grid, and what is left of it
 * inside one tile.
 *
 * The order of the two steps here is what keeps borders shared. Coordinates are
 * quantised to the tile's integer grid first, so two areas along a border round
 * to the same integers, and only then clipped. Clipping works on integers that
 * both sides already agree on, so the cut lands in the same place for both.
 * Doing it the other way round would cut first from unrounded coordinates and
 * let the two sides round apart.
 */

/** Tiles are cut with a margin, so a renderer can draw a line across the join. */
export const TILE_BUFFER = 64;

export type TileAddress = { z: number; x: number; y: number };

export type TileBox = [
	west: number,
	south: number,
	east: number,
	north: number,
];

/** Where a coordinate sits on the world tile grid at this zoom, tiles as units. */
export const worldTile = ([longitude, latitude]: Coordinate, z: number) => {
	const scale = 2 ** z;
	const latitudeRadians =
		(Math.min(Math.max(latitude, -85.0511), 85.0511) * Math.PI) / 180;
	return [
		((longitude + 180) / 360) * scale,
		((1 -
			Math.log(
				Math.tan(latitudeRadians) + 1 / Math.cos(latitudeRadians),
			) /
				Math.PI) /
			2) *
			scale,
	] as const;
};

/**
 * One axis of a zoom 0 world position as an integer inside one tile. Scaling
 * by a power of two is exact, so this is the same number worldTile gives at
 * the tile's own zoom: a caller can project a coordinate once and place it in
 * every tile from that.
 */
const tileUnits = (world: number, scale: number, tile: number) =>
	Math.round((world * scale - tile) * TILE_EXTENT);

export const toTileUnits = (world: number, z: number, tile: number) =>
	tileUnits(world, 2 ** z, tile);

/** The same coordinate as integers inside one tile, y downwards from the top. */
export const toTileGrid = (
	coordinate: Coordinate,
	{ z, x, y }: TileAddress,
): [number, number] => {
	const [worldX, worldY] = worldTile(coordinate, 0);
	return [toTileUnits(worldX, z, x), toTileUnits(worldY, z, y)];
};

/**
 * The longitude/latitude box a tile covers, including its buffer, so a caller
 * can tell which areas can possibly appear in it without projecting any of
 * them.
 */
export const tileBounds = (
	{ z, x, y }: TileAddress,
	buffer = TILE_BUFFER,
): TileBox => {
	const scale = 2 ** z;
	const margin = buffer / TILE_EXTENT;
	const longitude = (tileX: number) => (tileX / scale) * 360 - 180;
	const latitude = (tileY: number) =>
		(Math.atan(Math.sinh(Math.PI * (1 - (2 * tileY) / scale))) * 180) /
		Math.PI;
	return [
		longitude(x - margin),
		latitude(y + 1 + margin),
		longitude(x + 1 + margin),
		latitude(y - margin),
	];
};

/** The tiles at this zoom that a longitude/latitude box reaches. */
export const tilesCovering = (
	[west, south, east, north]: TileBox,
	z: number,
): TileAddress[] => {
	const [minX, minY] = worldTile([west, north], z);
	const [maxX, maxY] = worldTile([east, south], z);
	const limit = 2 ** z - 1;
	const clamp = (value: number) =>
		Math.min(Math.max(Math.floor(value), 0), limit);
	const tiles: TileAddress[] = [];
	for (let x = clamp(minX); x <= clamp(maxX); x += 1)
		for (let y = clamp(minY); y <= clamp(maxY); y += 1)
			tiles.push({ z, x, y });
	return tiles;
};

type Point = [number, number];

/**
 * Sutherland-Hodgman against one edge of the tile square.
 *
 * Chosen over a general polygon clipper because it is exactly determined by the
 * two coordinates of a segment: the same segment always yields the same cut,
 * whichever area is being clipped. A general clipper decides intersections from
 * the whole polygon and can place the same border's cut differently on each
 * side of it.
 */
const clipToEdge = (
	ring: Point[],
	axis: 0 | 1,
	boundary: number,
	keepAbove: boolean,
): Point[] => {
	const out: Point[] = [];
	const first = ring[0]!;
	let from = first;
	let fromIn = keepAbove ? from[axis] >= boundary : from[axis] <= boundary;
	for (let next = 1; next <= ring.length; next += 1) {
		const to = next === ring.length ? first : ring[next]!;
		const toIn = keepAbove ? to[axis] >= boundary : to[axis] <= boundary;
		if (fromIn) out.push(from);
		if (fromIn !== toIn)
			out.push(
				at(from, to, (boundary - from[axis]) / (to[axis] - from[axis])),
			);
		from = to;
		fromIn = toIn;
	}
	return out;
};

const at = (from: Point, to: Point, ratio: number): Point => [
	Math.round(from[0] + (to[0] - from[0]) * ratio),
	Math.round(from[1] + (to[1] - from[1]) * ratio),
];

const clipToTile = (ring: Point[], buffer: number, edges = 0b1111): Point[] => {
	const low = -buffer;
	const high = TILE_EXTENT + buffer;
	let clipped = ring;
	for (let edge = 0; edge < 4; edge += 1) {
		if ((edges & (1 << edge)) === 0) continue;
		if (clipped.length === 0) return clipped;
		const axis = edge < 2 ? 0 : 1;
		const keepAbove = edge % 2 === 0;
		clipped = clipToEdge(clipped, axis, keepAbove ? low : high, keepAbove);
	}
	return tidyTileRing(clipped);
};

const tidyTileRing = (ring: Point[]): Point[] => {
	// Consecutive duplicates come from cutting a segment that ends exactly on
	// the boundary or from rounding adjacent vertices to the same point.
	let count = 0;
	for (const point of ring) {
		const previous = ring[count - 1];
		if (!previous || point[0] !== previous[0] || point[1] !== previous[1])
			ring[count++] = point;
	}
	ring.length = count;
	return count < 3 ? [] : ring;
};

/**
 * One ring cut to the tile square and its buffer. Returns an empty ring when
 * nothing of it is inside, which is how a feature leaves a tile it never
 * reaches.
 */
export const clipRing = (ring: Point[], buffer = TILE_BUFFER): Point[] =>
	clipToTile(
		ring.length > 1 &&
			ring[0]![0] === ring[ring.length - 1]![0] &&
			ring[0]![1] === ring[ring.length - 1]![1]
			? ring.slice(0, -1)
			: ring,
		buffer,
	);

/** Vertices per block in a WorldRing, each block with its own extent. */
const BLOCK = 32;

/**
 * A ring on the zoom 0 world grid, x and y interleaved, with its extent there
 * and a binary tree of extents over consecutive blocks of BLOCK vertices.
 * Each extent stores minimum x and y then maximum x and y.
 */
export type WorldRing = {
	world: Float64Array;
	box: [minX: number, minY: number, maxX: number, maxY: number];
	boundsTree: Float64Array;
	leafCount: number;
};

const projectBlock = (
	ring: Coordinate[],
	world: Float64Array,
	start: number,
	end: number,
	bounds: WorldRing["box"] | Float64Array,
	offset: number,
) => {
	let west = Infinity;
	let north = Infinity;
	let east = -Infinity;
	let south = -Infinity;
	for (let index = start; index < end; index += 1) {
		const [x, y] = worldTile(ring[index]!, 0);
		world[index * 2] = x;
		world[index * 2 + 1] = y;
		west = Math.min(west, x);
		north = Math.min(north, y);
		east = Math.max(east, x);
		south = Math.max(south, y);
	}
	bounds[offset] = west;
	bounds[offset + 1] = north;
	bounds[offset + 2] = east;
	bounds[offset + 3] = south;
};

const EMPTY_TREE = new Float64Array(0);

export const toWorldRing = (ring: Coordinate[]): WorldRing => {
	const world = new Float64Array(ring.length * 2);
	if (ring.length <= BLOCK) {
		// For one block the ring's box is the entire hierarchy.
		const box: WorldRing["box"] = [0, 0, 0, 0];
		projectBlock(ring, world, 0, ring.length, box, 0);
		return { world, box, boundsTree: EMPTY_TREE, leafCount: 1 };
	}
	const leafCount = 2 ** Math.ceil(Math.log2(Math.ceil(ring.length / BLOCK)));
	// Heap order: root at 1, leaf blocks at leafCount.
	const boundsTree = new Float64Array(leafCount * 8);
	for (let leaf = 0; leaf < leafCount; leaf += 1) {
		const start = leaf * BLOCK;
		projectBlock(
			ring,
			world,
			start,
			Math.min(start + BLOCK, ring.length),
			boundsTree,
			(leafCount + leaf) * 4,
		);
	}
	for (let node = leafCount - 1; node > 0; node -= 1) {
		const parent = node * 4;
		const left = node * 8;
		const right = left + 4;
		boundsTree[parent] = Math.min(boundsTree[left]!, boundsTree[right]!);
		boundsTree[parent + 1] = Math.min(
			boundsTree[left + 1]!,
			boundsTree[right + 1]!,
		);
		boundsTree[parent + 2] = Math.max(
			boundsTree[left + 2]!,
			boundsTree[right + 2]!,
		);
		boundsTree[parent + 3] = Math.max(
			boundsTree[left + 3]!,
			boundsTree[right + 3]!,
		);
	}
	return {
		world,
		box: [boundsTree[4]!, boundsTree[5]!, boundsTree[6]!, boundsTree[7]!],
		boundsTree,
		leafCount,
	};
};

/** The first edge, in the order clipToTile cuts them, a point lies beyond. */
const INSIDE = 0;
const WEST = 1;
const EAST = 2;
const NORTH = 3;
const SOUTH = 4;
/** A block whose vertices are not all on the same side of the tile. */
const MIXED = 5;

const edgeOf = (tileX: number, tileY: number, low: number, high: number) =>
	tileX < low
		? WEST
		: tileX > high
			? EAST
			: tileY < low
				? NORTH
				: tileY > high
					? SOUTH
					: INSIDE;

/** The edge a whole block lies beyond, from its extent on the tile's grid. */
const blockEdge = (
	west: number,
	north: number,
	east: number,
	south: number,
	low: number,
	high: number,
) => {
	if (east < low) return WEST;
	if (west > high) return EAST;
	if (west < low || east > high) return MIXED;
	if (south < low) return NORTH;
	if (north > high) return SOUTH;
	return north < low || south > high ? MIXED : INSIDE;
};

/**
 * clipRing for a ring toWorldRing has projected, placing it in the tile
 * itself, with the same result for far less work.
 *
 * Each vertex is coded by the first edge it lies beyond. A run of vertices
 * beyond the same edge reaches that edge's cut unchanged and still
 * consecutive, since none of its segments crosses an edge cut before it, and
 * the cut drops the whole run, keeping only where the segments into and out of
 * it cross. So only a run's first and last vertices can change the result,
 * and only those are placed and clipped: a coastline that leaves the tile
 * costs two points each time it does, rather than every vertex.
 *
 * Rounding never reorders values, so an extent that rounds wholly beyond
 * one edge has every vertex beyond it. A binary tree over consecutive vertex
 * blocks lets a whole subtree become one run without examining its children.
 * Only mixed leaf blocks need individual vertex classification.
 */
export const clipWorldRing = (
	{ world, box: [minX, minY, maxX, maxY], boundsTree, leafCount }: WorldRing,
	{ z, x, y }: TileAddress,
	buffer = TILE_BUFFER,
): Point[] => {
	const scale = 2 ** z;
	const low = -buffer;
	const high = TILE_EXTENT + buffer;
	const left = tileUnits(minX, scale, x);
	const right = tileUnits(maxX, scale, x);
	const top = tileUnits(minY, scale, y);
	const bottom = tileUnits(maxY, scale, y);
	if (
		right < low ||
		left > high ||
		bottom < low ||
		top > high ||
		(left === right && top === bottom)
	)
		return [];

	const vertices = world.length / 2;
	// As clipRing does, a closing vertex that repeats the first is dropped.
	const count =
		vertices > 1 &&
		tileUnits(world[0]!, scale, x) ===
			tileUnits(world[vertices * 2 - 2]!, scale, x) &&
		tileUnits(world[1]!, scale, y) ===
			tileUnits(world[vertices * 2 - 1]!, scale, y)
			? vertices - 1
			: vertices;
	// Clipping a segment cannot create a point outside the original extent on
	// either axis. Skip the passes whose edge never meets that extent.
	const edges =
		Number(!(left >= low)) |
		(Number(!(right <= high)) << 1) |
		(Number(!(top >= low)) << 2) |
		(Number(!(bottom <= high)) << 3);
	if (edges === 0 || boundsTree.length === 0) {
		const points: Point[] = [];
		let previousX = NaN;
		let previousY = NaN;
		for (let index = 0; index < count; index += 1) {
			const pointX = tileUnits(world[index * 2]!, scale, x);
			const pointY = tileUnits(world[index * 2 + 1]!, scale, y);
			if (edges !== 0 || pointX !== previousX || pointY !== previousY)
				points.push([pointX, pointY]);
			previousX = pointX;
			previousY = pointY;
		}
		if (edges !== 0) return clipToTile(points, buffer, edges);
		return points.length >= 3 ? points : [];
	}
	const runs: Array<{ first: number; last: number; edge: number }> = [];
	const append = (first: number, last: number, edge: number) => {
		const previous = runs[runs.length - 1];
		if (previous?.edge === edge) previous.last = last;
		else runs.push({ first, last, edge });
	};
	const visit = (node: number, first: number, end: number) => {
		if (first >= count) return;
		const offset = node * 4;
		const edge = blockEdge(
			tileUnits(boundsTree[offset]!, scale, x),
			tileUnits(boundsTree[offset + 1]!, scale, y),
			tileUnits(boundsTree[offset + 2]!, scale, x),
			tileUnits(boundsTree[offset + 3]!, scale, y),
			low,
			high,
		);
		if (edge !== MIXED) {
			append(first, Math.min(end, count) - 1, edge);
		} else if (node < leafCount) {
			const middle = (first + end) / 2;
			visit(node * 2, first, middle);
			visit(node * 2 + 1, middle, end);
		} else {
			for (let index = first; index < Math.min(end, count); index += 1)
				append(
					index,
					index,
					edgeOf(
						tileUnits(world[index * 2]!, scale, x),
						tileUnits(world[index * 2 + 1]!, scale, y),
						low,
						high,
					),
				);
		}
	};
	visit(1, 0, leafCount * BLOCK);
	const kept: Point[] = [];
	const keep = (index: number) =>
		kept.push([
			tileUnits(world[index * 2]!, scale, x),
			tileUnits(world[index * 2 + 1]!, scale, y),
		]);
	for (let index = 0; index < runs.length; index += 1) {
		const run = runs[index]!;
		if (run.edge === INSIDE) {
			for (let vertex = run.first; vertex <= run.last; vertex += 1)
				keep(vertex);
			continue;
		}
		// The first and last runs are adjacent around the ring.
		const previous = runs[(index + runs.length - 1) % runs.length]!;
		const next = runs[(index + 1) % runs.length]!;
		if (
			previous.edge !== run.edge ||
			(run.first === run.last && next.edge !== run.edge)
		)
			keep(run.first);
		if (run.last !== run.first && next.edge !== run.edge) keep(run.last);
	}
	return clipToTile(kept, buffer, edges);
};

/** Twice the signed area, positive when the ring runs clockwise on the screen. */
export const signedArea = (ring: Point[]) => {
	let total = 0;
	for (let i = 0; i < ring.length; i += 1) {
		const from = ring[i]!;
		const to = ring[(i + 1) % ring.length]!;
		total += from[0] * to[1] - to[0] * from[1];
	}
	return total;
};

/**
 * Wound the way a vector tile requires: an outer ring clockwise on the screen,
 * a hole anticlockwise. Source releases are not consistent about this, and a
 * renderer reads a wrongly wound outer ring as a hole.
 */
export const wind = (ring: Point[], outer: boolean): Point[] =>
	signedArea(ring) >= 0 === outer ? ring : [...ring].reverse();
