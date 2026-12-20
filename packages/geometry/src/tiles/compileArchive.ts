import { ArchiveBuilder, tileId, type Gzip } from "./pmtiles.ts";
import type { TileTier } from "./simplifyGeometry.ts";
import {
	tileBounds,
	tilesCovering,
	type TileAddress,
	type TileBox,
} from "./tileGrid.ts";
import {
	boundsOf,
	tileFeatures,
	featuresByTile,
	MAX_ZOOM,
	MIN_ZOOM,
	ZOOM_TIERS,
	type MapFeature,
} from "./tileset.ts";
import type { GeoJsonGeometry } from "./types.ts";
import { tileEncoder } from "./vectorTile.ts";

export const LAYER_NAME = "boundaries";
export type ArchiveOptions = {
	name: string;
	description: string;
	attribution: string;
	names: Map<string, string>;
	gzip: Gzip;
};

/** Write the archive of tiles for one release's shared-arc tiers. */
export function compileArchive(
	areasForTier: (tier: TileTier) => Map<string, GeoJsonGeometry>,
	ids: Map<string, number>,
	options: ArchiveOptions,
) {
	if (!ids.size)
		throw new Error(`No geometry is available for ${options.name}.`);

	const bounds: TileBox = [Infinity, Infinity, -Infinity, -Infinity];
	const archive = new ArchiveBuilder(options.gzip);
	const encode = tileEncoder(LAYER_NAME);
	for (const band of ZOOM_TIERS) {
		const areas = areasForTier(band.tier);

		const features: MapFeature[] = [];
		for (const [code, geometry] of areas) {
			const box = boundsOf(geometry);
			bounds[0] = Math.min(bounds[0], box[0]);
			bounds[1] = Math.min(bounds[1], box[1]);
			bounds[2] = Math.max(bounds[2], box[2]);
			bounds[3] = Math.max(bounds[3], box[3]);
			features.push({
				id: ids.get(code)!,
				code,
				name: options.names.get(code) ?? code,
				geometry,
				bounds: box,
			});
		}
		for (let zoom = band.minZoom; zoom <= band.maxZoom; zoom += 1) {
			const reaching = featuresByTile(features, zoom);
			const ordered: {
				id: number;
				address: TileAddress;
				candidates: MapFeature[];
			}[] = [];
			const size = 2 ** zoom;
			for (const address of tilesCovering(bounds, zoom)) {
				const candidates = reaching.get(address.x * size + address.y);
				if (candidates)
					ordered.push({
						id: tileId(zoom, address.x, address.y),
						address,
						candidates,
					});
			}
			ordered.sort((left, right) => left.id - right.id);
			for (const { id, address, candidates } of ordered) {
				const inTile = tileFeatures(
					candidates,
					address,
					tileBounds(address),
				);
				if (inTile.length > 0) archive.add(id, encode(inTile));
			}
		}
	}

	const body = archive.finish({
		minZoom: MIN_ZOOM,
		maxZoom: MAX_ZOOM,
		bounds,
		centre: [
			(bounds[0] + bounds[2]) / 2,
			(bounds[1] + bounds[3]) / 2,
			ZOOM_TIERS[0]!.maxZoom,
		],
		// A renderer reads the archive alone, so what it needs to draw and to
		// cite travels inside it.
		metadata: {
			name: options.name,
			description: options.description,
			attribution: options.attribution,
			format: "pbf",
			vector_layers: [
				{
					id: LAYER_NAME,
					description: options.description,
					minzoom: MIN_ZOOM,
					maxzoom: MAX_ZOOM,
					fields: {
						code: "String",
						name: "String",
					},
				},
			],
		},
	});

	return { archive: body, bounds, tileCount: archive.tileCount, ids };
}
