import { gzipSync } from "node:zlib";
import { buildGeoJson } from "@uk-data-atlas/geometry/tiles/node";
import { buildGeoParquet } from "@uk-data-atlas/geometry/tiles/node";
import { compileTileset, LAYER_NAME } from "@uk-data-atlas/geometry/tiles";
import { MAX_ZOOM, MIN_ZOOM } from "@uk-data-atlas/geometry/tiles";
import { TOPOLOGY_METHOD } from "@uk-data-atlas/geometry/tiles";
import type { GeometryTier, TierGeometry } from "@uk-data-atlas/geometry/tiles";
import { releaseKey } from "@uk-data-atlas/geography";
import { sha256 } from "@uk-data-atlas/artifacts";
import { NON_COVERAGE_RELEASES } from "../geographies/nonCoverageReleases.ts";
import {
	buildFullDetailParquet,
	GEOJSON_TIERS,
} from "@uk-data-atlas/geometry/tiles/node";

export type MapGeometryCache = Parameters<typeof buildFullDetailParquet>[0];

/**
 * One boundary release compiled into everything a map needs: the archive of
 * tiles, and the descriptor that says what they are and what they were made
 * from.
 *
 * The descriptor is the only document a client has to read. It names the
 * publisher file behind the shapes, the hash of the archive built from it and
 * the terms the generalisation was done on, so a drawing can be traced back to
 * its source without trusting this API.
 */

export { LAYER_NAME };

import type { MapResourceDescriptor } from "@uk-data-atlas/geometry/tiles";

export type BoundaryReleaseSummary = {
	id: string;
	geography: string;
	title: string;
	source: {
		publisher: string;
		url: string;
		licence: { name: string; url?: string };
	};
};

// Small tiles otherwise keep a full default zlib output buffer until the
// archive is assembled. Chunk size controls allocation, not the gzip stream.
const smallTileGzip = { chunkSize: 512 };
const mediumTileGzip = { chunkSize: 4096 };
const gzipTile = (bytes: Uint8Array) =>
	gzipSync(
		bytes,
		bytes.length <= 480
			? smallTileGzip
			: bytes.length <= 4000
				? mediumTileGzip
				: undefined,
	);

export const compileMapResource = (
	cache: MapGeometryCache,
	release: BoundaryReleaseSummary,
	/** Each area's name in this release, for the label a renderer draws. */
	names: Map<string, string>,
	artifact: string,
): {
	archive: Buffer;
	descriptor: MapResourceDescriptor;
} => {
	const { geography, id: boundaryRelease } = release;
	// Some releases take shapes from a publisher file covering more areas
	// than the release. Unpack just the release's areas as the tiler reads them.
	function* areas() {
		for (const code of cache.codes(geography, boundaryRelease)) {
			if (names.size > 0 && !names.has(code)) continue;
			const geometry = cache.get(geography, boundaryRelease, code);
			if (geometry) yield [code, geometry] as const;
		}
	}
	const name = `${geography}/${boundaryRelease}`;
	const attributionText = `Contains ${release.source.publisher} data, ${release.source.licence.name}`;
	const attribution = {
		text: attributionText,
		publisher: release.source.publisher,
		sourceUrl: release.source.url,
		licence: release.source.licence,
		href: `/v1/attribution?boundaryReleases=${geography}/${boundaryRelease}`,
	};
	const id = releaseKey(geography, boundaryRelease);
	const features: MapResourceDescriptor["features"] = [];
	const compileDownloads = (
		compiled: TierGeometry<GeometryTier>,
		numbered: Map<string, number>,
	) => {
		const { tier } = compiled;
		const rows = [...compiled.areas].map(([code, geometry]) => ({
			id: numbered.get(code)!,
			code,
			name: names.get(code) ?? code,
			geometry,
		}));
		const base = {
			tier,
			toleranceM: compiled.toleranceM,
			rowCount: compiled.areas.size,
			coordinates: compiled.verticesAfter,
		};
		const parquet = buildGeoParquet(rows, {
			mapResource: id,
			tier,
			toleranceM: compiled.toleranceM,
			topology: "shared-arc",
			attribution: attribution.text,
			geometrySourceInputHash:
				cache.provenance(geography, boundaryRelease).inputHash ?? null,
		});
		const downloads: MapResourceDescriptor["features"] = [
			{
				...base,
				format: "geoparquet-1.1",
				href: `/v1/map-resources/${id}/features?tier=${tier}`,
				bytes: parquet.length,
				contentHash: sha256(parquet),
			},
		];
		if (GEOJSON_TIERS.includes(tier)) {
			const geoJson = buildGeoJson(rows, {
				mapResource: id,
				tier,
				attribution: attribution.text,
			});
			downloads.push({
				...base,
				format: "geojson",
				href: `/v1/map-resources/${id}/features?tier=${tier}&format=geojson`,
				bytes: geoJson.bytes,
				contentHash: geoJson.contentHash,
				gzipBytes: geoJson.gzipped.length,
			});
		}
		// Zoom bands build from low to high. List downloads in reverse tier order.
		features.unshift(...downloads);
	};
	const {
		archive: archiveBytes,
		arcCount,
		ids,
		bounds,
		tileCount,
		tiers,
		zooms,
	} = compileTileset(areas(), {
		name,
		description: release.title,
		attribution: attributionText,
		names,
		gzip: gzipTile,
		overlappingEdges: NON_COVERAGE_RELEASES[name],
		retainTiers: false,
		onTier: compileDownloads,
	});
	const archive = Buffer.from(
		archiveBytes.buffer,
		archiveBytes.byteOffset,
		archiveBytes.byteLength,
	);
	const full = buildFullDetailParquet(
		cache,
		{
			geography,
			boundaryRelease,
			attribution: attribution.text,
			topology: "shared-arc",
		},
		names,
	);
	if (full)
		features.unshift({
			tier: "full",
			toleranceM: 0,
			rowCount: full.rowCount,
			coordinates: full.coordinates,
			format: "geoparquet-1.1",
			href: `/v1/map-resources/${id}/features?tier=full`,
			bytes: full.body.length,
			contentHash: full.contentHash,
		});
	return {
		archive,
		descriptor: {
			id,
			geography,
			boundaryRelease,
			title: release.title,
			topology: "shared-arc",
			areaCount: ids.size,
			arcCount,
			bounds,
			tiles: {
				artifact,
				href: `/v1/map-resources/${geography}/${boundaryRelease}.pmtiles`,
				format: "pmtiles-3",
				tileFormat: "mvt-2.1",
				layer: LAYER_NAME,
				minZoom: MIN_ZOOM,
				maxZoom: MAX_ZOOM,
				zooms,
				tileCount,
				bytes: archive.length,
				contentHash: sha256(archive),
			},
			tiers,
			features,
			generalisation: TOPOLOGY_METHOD,
			geometrySource: cache.provenance(
				geography,
				boundaryRelease,
			) as unknown as Record<string, unknown>,
			attribution,
		},
	};
};
