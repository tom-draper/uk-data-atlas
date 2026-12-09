import { featureIds } from "./featureIds.ts";
import { decomposeArcs } from "./arcs.ts";
import { compileArchive, type ArchiveOptions } from "./compileArchive.ts";
import {
	GEOMETRY_TIERS,
	isGeometryTier,
	type GeometryTier,
	type TileTier,
} from "./simplifyGeometry.ts";
import type { TileBox } from "./tileGrid.ts";
import { ZOOM_TIERS } from "./tileset.ts";
import { tierCompiler, type TierGeometry } from "./topologyTiers.ts";
import type { GeoJsonGeometry } from "./types.ts";
export { LAYER_NAME } from "./compileArchive.ts";
export type TilesetOptions = ArchiveOptions & {
	/**
	 * How many edges the release is known to have on more than two areas. A
	 * release with exactly this many is tiled, overlaps and all; any other
	 * count is refused, so a change in the source is noticed. Zero by default.
	 */
	overlappingEdges?: number;
	retainTiers?: boolean;
	/** Called for each published tier, not for tiles-only ones. */
	onTier?: (
		tier: TierGeometry<GeometryTier>,
		ids: Map<string, number>,
	) => void;
};

export class NonCoverageError extends Error {
	readonly edgeCount: number;
	readonly areaCodes: readonly string[];
	constructor(
		message: string,
		edgeCount: number,
		areaCodes: readonly string[],
	) {
		super(message);
		this.edgeCount = edgeCount;
		this.areaCodes = areaCodes;
	}
}

export type CompiledTileset = {
	archive: Uint8Array;
	arcCount: number;
	bounds: TileBox;
	tileCount: number;
	/** Each feature's id, the same at every zoom and in every flat download. */
	ids: Map<string, number>;
	/** Each tier's generalised areas, for downloads that must match the tiles. */
	compiledTiers: Map<GeometryTier, TierGeometry<GeometryTier>>;
	tiers: Array<{
		tier: TileTier;
		toleranceM: number;
		coordinates: number;
		refinedArcs: number;
	}>;
	zooms: Array<{
		minZoom: number;
		maxZoom: number;
		tier: TileTier;
		toleranceM: number;
	}>;
};

/**
 * Tile one boundary release into a PMTiles archive. Borders are decomposed into
 * shared arcs and generalised once per tier, so neighbouring areas never gap or
 * overlap at any zoom. Throws when the areas are not a coverage, since such a
 * release cannot be tiled without drawing one area over another, unless the
 * caller names exactly how many over-shared edges it has.
 */
export const compileTileset = (
	areas: Map<string, GeoJsonGeometry>,
	options: TilesetOptions,
): CompiledTileset => {
	if (areas.size === 0)
		throw new Error(`No geometry is available for ${options.name}.`);
	const topology = decomposeArcs(areas);
	const expected = options.overlappingEdges ?? 0;
	if (expected > 0 && topology.overlappingEdges !== expected)
		throw new Error(
			`${options.name} has ${topology.overlappingEdges} edges on more than two areas, not the ${expected} expected. Check the source, then update the expected count.`,
		);
	if (topology.overlappingEdges > expected) {
		const codes = topology.overlappingAreaCodes;
		const sample = codes.slice(0, 20).join(", ");
		const remaining =
			codes.length > 20 ? `, ... (${codes.length - 20} more)` : "";
		throw new NonCoverageError(
			`${options.name} is not a coverage: ${topology.overlappingEdges} edges lie on more than two areas, so it cannot be tiled without drawing one over another. Offending area codes: ${sample}${remaining}.`,
			topology.overlappingEdges,
			codes,
		);
	}

	const ids = featureIds([...areas.keys()]);
	const compile = tierCompiler(topology);
	const compiledTiers: CompiledTileset["compiledTiers"] = new Map();
	if (options.retainTiers !== false)
		for (const tier of Object.keys(GEOMETRY_TIERS).filter(isGeometryTier))
			compiledTiers.set(tier, compile(tier));
	const tiers: CompiledTileset["tiers"] = [];
	const archive = compileArchive(
		(tier) => {
			const published = isGeometryTier(tier)
				? (compiledTiers.get(tier) ?? compile(tier))
				: undefined;
			const compiled = published ?? compile(tier);
			tiers.push({
				tier,
				toleranceM: compiled.toleranceM,
				coordinates: compiled.verticesAfter,
				refinedArcs: compiled.refinedArcs,
			});
			if (published) options.onTier?.(published, ids);
			return compiled.areas;
		},
		ids,
		options,
	);
	return {
		...archive,
		arcCount: topology.arcs.length,
		compiledTiers,
		tiers,
		zooms: ZOOM_TIERS.map((band) => ({
			minZoom: band.minZoom,
			maxZoom: band.maxZoom,
			tier: band.tier,
			toleranceM: tiers.find((entry) => entry.tier === band.tier)!
				.toleranceM,
		})),
	};
};
