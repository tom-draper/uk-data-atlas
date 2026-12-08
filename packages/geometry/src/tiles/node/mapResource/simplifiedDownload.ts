import { unpackGeometry } from "@uk-data-atlas/geography";
import { decomposeArcs } from "../../arcs.ts";
import { compileTiers } from "../../topologyTiers.ts";
import { featureIds } from "../../featureIds.ts";
import type { GeometryTier } from "../../simplifyGeometry.ts";
import type { MapGeometryCache } from "./geometryCache.ts";
import { buildGeoJsonBody } from "./geoJson.ts";
import { buildGeoParquet } from "./geoParquet.ts";
import type { FullDetailRelease } from "./fullDetail.ts";

export type SimplifiedDownload = {
	tier: Exclude<GeometryTier, "full">;
	format: "geoparquet" | "geojson";
};

export const buildSimplifiedDownload = (
	cache: MapGeometryCache,
	release: FullDetailRelease,
	names: Map<string, string>,
	download: SimplifiedDownload,
): Buffer | undefined => {
	const { geography, boundaryRelease } = release;
	if (release.topology !== "shared-arc") return undefined;
	// Each area is unpacked as the decomposition reaches it and dropped after,
	// rather than holding the whole release as GeoJSON alongside its topology.
	const areas = function* () {
		for (const code of cache.codes(geography, boundaryRelease)) {
			if (names.size > 0 && !names.has(code)) continue;
			const packed = cache.packed(geography, boundaryRelease, code);
			if (packed) yield [code, unpackGeometry(packed)] as const;
		}
	};
	const topology = decomposeArcs(areas());
	if (!topology.areas.size || topology.overlappingEdges) return undefined;
	const compiled = compileTiers(topology, [download.tier]).get(
		download.tier,
	)!;
	const numbered = featureIds([...topology.areas.keys()]);
	const rows = [...compiled.areas].map(([code, geometry]) => ({
		id: numbered.get(code)!,
		code,
		name: names.get(code) ?? code,
		geometry,
	}));
	const mapResource = `${geography}/${boundaryRelease}`;
	if (download.format === "geojson")
		return buildGeoJsonBody(rows, {
			mapResource,
			tier: download.tier,
			attribution: release.attribution,
		});
	return buildGeoParquet(rows, {
		mapResource,
		tier: download.tier,
		toleranceM: compiled.toleranceM,
		topology: "shared-arc",
		attribution: release.attribution,
		geometrySourceInputHash:
			cache.provenance(geography, boundaryRelease).inputHash ?? null,
	});
};
