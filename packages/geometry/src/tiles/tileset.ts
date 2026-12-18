import type { Coordinate } from "./types.ts";
import type { GeoJsonGeometry } from "./types.ts";
import type { TileTier } from "./simplifyGeometry.ts";
import {
	clipWorldRing,
	TILE_BUFFER,
	toWorldRing,
	wind,
	worldTile,
	type TileAddress,
	type TileBox,
	type WorldRing,
} from "./tileGrid.ts";
import { encodeTile, TILE_EXTENT, type TileFeature } from "./vectorTile.ts";

/**
 * Which generalisation a zoom level is drawn from, and the tiles themselves.
 *
 * A tile is 4,096 units across whatever ground it covers, so detail finer than
 * one unit cannot be drawn and only costs bytes. At the United Kingdom's
 * latitudes a unit is about 5,750 metres at zoom 0 and halves with every zoom,
 * so each tier is used down to the zoom where its tolerance stops being worth
 * carrying. Zooms 6 and 7 draw from a tiles-only tier between `low` and
 * `medium`: a screen pixel there covers 370 to 730 metres, so most of
 * `medium`'s detail is never seen. The pyramid stops at zoom 12, where a unit
 * is roughly 1.4 metres and the `high` tier is already finer than the grid; a renderer over-zooms
 * past it rather than the resource storing sixteen times the tiles to say the
 * same thing.
 */
export const ZOOM_TIERS: ReadonlyArray<{
	minZoom: number;
	maxZoom: number;
	tier: TileTier;
}> = [
	{ minZoom: 0, maxZoom: 5, tier: "low" },
	{ minZoom: 6, maxZoom: 7, tier: "medium-low" },
	{ minZoom: 8, maxZoom: 9, tier: "medium" },
	{ minZoom: 10, maxZoom: 12, tier: "high" },
];

export const MIN_ZOOM = ZOOM_TIERS[0]!.minZoom;
export const MAX_ZOOM = ZOOM_TIERS[ZOOM_TIERS.length - 1]!.maxZoom;

export const tierForZoom = (zoom: number): TileTier => {
	const band = ZOOM_TIERS.find(
		(entry) => zoom >= entry.minZoom && zoom <= entry.maxZoom,
	);
	if (!band) throw new Error(`No tier is published for zoom ${zoom}.`);
	return band.tier;
};

/** One area as a map feature: what a tile carries, and where it is. */
export type MapFeature = {
	/**
	 * Stable for the life of the resource. Vector tile ids are integers and a
	 * renderer holds per-feature state against them, so a join table publishes
	 * this alongside the code rather than leaving it to the encoder.
	 */
	id: number;
	code: string;
	name: string;
	geometry: GeoJsonGeometry;
	bounds: TileBox;
	worldBounds?: WorldRing["box"];
	/**
	 * The geometry's rings projected for tiling, filled in the first time the
	 * feature reaches a tile. A release is cut into thousands of tiles, and
	 * projecting every vertex again for each one was most of the cost of
	 * tiling a coastline. Held here, they go when the zoom band's features do.
	 * Polygon parts are indexed at the current zoom to skip distant islands.
	 */
	projected?: {
		polygons: WorldRing[][];
		tiles?: { zoom: number; polygons: Map<number, WorldRing[][]> };
	};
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
	return Array.isArray(polygons) ? (polygons as Coordinate[][][]) : [];
};

export const boundsOf = (geometry: GeoJsonGeometry): TileBox => {
	let west = Infinity;
	let south = Infinity;
	let east = -Infinity;
	let north = -Infinity;
	for (const polygon of polygonsOf(geometry))
		for (const ring of polygon)
			for (const [longitude, latitude] of ring) {
				west = Math.min(west, longitude!);
				east = Math.max(east, longitude!);
				south = Math.min(south, latitude!);
				north = Math.max(north, latitude!);
			}
	return [west, south, east, north];
};

const overlaps = (
	[west, south, east, north]: TileBox,
	[otherWest, otherSouth, otherEast, otherNorth]: TileBox,
) =>
	west <= otherEast &&
	otherWest <= east &&
	south <= otherNorth &&
	otherSouth <= north;

// Include the buffer and a grid unit for rounding. The final geographic
// bounds test still decides whether a feature reaches a tile.
const CANDIDATE_MARGIN = (TILE_BUFFER + 1) / TILE_EXTENT;

const worldBoundsOf = ([
	west,
	south,
	east,
	north,
]: TileBox): WorldRing["box"] => {
	const [minX, minY] = worldTile([west, north], 0);
	const [maxX, maxY] = worldTile([east, south], 0);
	return [minX, minY, maxX, maxY];
};

const firstTile = (edge: number) =>
	Math.max(Math.ceil(edge - 1 - CANDIDATE_MARGIN), 0);
const lastTile = (edge: number, size: number) =>
	Math.min(Math.floor(edge + CANDIDATE_MARGIN), size - 1);

/**
 * The features that can reach each tile at one zoom, keyed by
 * `x * 2^zoom + y`, each list in the order it was given.
 */
export const featuresByTile = (features: MapFeature[], zoom: number) => {
	const byTile = new Map<number, MapFeature[]>();
	const size = 2 ** zoom;
	for (const feature of features) {
		const world = (feature.worldBounds ??= worldBoundsOf(feature.bounds));
		if (!world.every(Number.isFinite)) continue;
		const minX = world[0] * size;
		const minY = world[1] * size;
		const maxX = world[2] * size;
		const maxY = world[3] * size;
		const endX = lastTile(maxX, size);
		const endY = lastTile(maxY, size);
		const startY = firstTile(minY);
		for (let x = firstTile(minX); x <= endX; x += 1) {
			const flatX =
				Math.round((minX - x) * TILE_EXTENT) ===
				Math.round((maxX - x) * TILE_EXTENT);
			for (let y = startY; y <= endY; y += 1) {
				// Every vertex would round to the same point.
				if (
					flatX &&
					Math.round((minY - y) * TILE_EXTENT) ===
						Math.round((maxY - y) * TILE_EXTENT)
				)
					continue;
				const key = x * size + y;
				const reaching = byTile.get(key);
				if (reaching) reaching.push(feature);
				else byTile.set(key, [feature]);
			}
		}
	}
	return byTile;
};

/** Index polygon parts separately so distant islands do not reach every tile. */
const polygonsByTile = (polygons: WorldRing[][], zoom: number) => {
	const byTile = new Map<number, WorldRing[][]>();
	const size = 2 ** zoom;
	for (const polygon of polygons) {
		const outer = polygon[0];
		if (!outer) continue;
		const [west, north, east, south] = outer.box;
		const startX = firstTile(west * size);
		const startY = firstTile(north * size);
		const endX = lastTile(east * size, size);
		const endY = lastTile(south * size, size);
		for (let x = startX; x <= endX; x += 1)
			for (let y = startY; y <= endY; y += 1) {
				const key = x * size + y;
				const reaching = byTile.get(key);
				if (reaching) reaching.push(polygon);
				else byTile.set(key, [polygon]);
			}
	}
	return byTile;
};

/**
 * What is left of each area inside one tile.
 *
 * A polygon whose outer ring falls outside the tile is not in the tile at all,
 * and neither are its holes. A hole that leaves while its outer ring stays is
 * cut to the tile like any other ring.
 */
export const tileFeatures = (
	features: MapFeature[],
	address: TileAddress,
	tileBounds: TileBox,
): TileFeature[] => {
	const inTile: TileFeature[] = [];
	for (const feature of features) {
		if (!overlaps(feature.bounds, tileBounds)) continue;
		const projected = (feature.projected ??= {
			polygons: polygonsOf(feature.geometry).map((polygon) =>
				polygon.map(toWorldRing),
			),
		});
		let polygons = projected.polygons;
		if (polygons.length > 1) {
			if (projected.tiles?.zoom !== address.z)
				projected.tiles = {
					zoom: address.z,
					polygons: polygonsByTile(polygons, address.z),
				};
			polygons =
				projected.tiles.polygons.get(
					address.x * 2 ** address.z + address.y,
				) ?? [];
		}
		const rings: Array<Array<[number, number]>> = [];
		for (const polygon of polygons) {
			const outer = polygon[0];
			if (!outer) continue;
			const clipped = clipWorldRing(outer, address);
			if (clipped.length === 0) continue;
			rings.push(wind(clipped, true));
			for (let ring = 1; ring < polygon.length; ring += 1) {
				const cut = clipWorldRing(polygon[ring]!, address);
				if (cut.length > 0) rings.push(wind(cut, false));
			}
		}
		if (rings.length > 0)
			inTile.push({
				id: feature.id,
				rings,
				properties: { code: feature.code, name: feature.name },
			});
	}
	return inTile;
};

/** One tile, or nothing when no area reaches it. */
export const buildTile = (
	layerName: string,
	features: MapFeature[],
	address: TileAddress,
	tileBounds: TileBox,
): Uint8Array | undefined => {
	const inTile = tileFeatures(features, address, tileBounds);
	return inTile.length === 0 ? undefined : encodeTile(layerName, inTile);
};
