import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { MultiPolygon, Polygon } from "@uk-data-atlas/geography";
import {
	boundsOf,
	toPolygons,
	type AreaGeometry,
	type Bounds,
} from "@uk-data-atlas/geography";
import type { GeometrySourceLookup } from "@uk-data-atlas/geometry";
import { multiPolygonAreaM2 } from "@uk-data-atlas/geometry/tiles";
import type { GeographyKind } from "@uk-data-atlas/geography";
import { releaseKey } from "@uk-data-atlas/geography";
import {
	appliesTo,
	offsetGeometry,
	readGridOffset,
} from "@uk-data-atlas/geometry";
import {
	applyReversedOffsets,
	loadSubstitutions,
	reversedOffsetProvenance,
	substitutionProvenance,
} from "@uk-data-atlas/geometry";
import {
	canServeAsWgs84,
	geometryProvenance,
	restoreEnclosedHoles,
	toWgs84Geometry,
} from "@uk-data-atlas/geography";
import { readShapefileFeatures } from "@uk-data-atlas/geometry/shapefile";
import {
	parseGeoJsonFeatures,
	parseGeoJsonProperties,
	type GeoJsonFeatures,
} from "@uk-data-atlas/geometry";
import { sha256 } from "@uk-data-atlas/artifacts";

/** Each feature's properties, without decoding GeoJSON geometry. */
const featureProperties = (
	shapefile: Array<{ properties?: unknown }> | undefined,
	content: Buffer,
): unknown[] => {
	if (shapefile) return shapefile.map((feature) => feature.properties);
	const parsed = parseGeoJsonProperties(content);
	return parsed.type === "FeatureCollection" ? parsed.properties : [];
};

export const readGeometries = (
	repositoryRoot: string,
	crosswalkId: string,
	endpoint: { geography: GeographyKind; boundaryRelease: string },
	geometrySources: GeometrySourceLookup,
	codePattern?: RegExp,
) => {
	const identity = releaseKey(endpoint.geography, endpoint.boundaryRelease);
	const source = geometrySources.get(identity);
	if (!source) {
		throw new Error(
			`${crosswalkId}: no raw geometry source is available for ${identity}.`,
		);
	}
	if (!canServeAsWgs84(source.crs)) {
		throw new Error(
			`${crosswalkId}: ${identity} geometry is ${source.crs} and has no transformation to WGS84.`,
		);
	}
	const offsets = (source.corrections ?? []).map((id) =>
		readGridOffset(repositoryRoot, id),
	);
	if (offsets.some((offset) => offset.crs !== source.crs)) {
		throw new Error(
			`${crosswalkId}: ${identity} has a correction for a different CRS.`,
		);
	}
	const inputPath = join(
		/* turbopackIgnore: true */ repositoryRoot,
		"data/source",
		source.input,
	);
	const content = readFileSync(inputPath);
	// Shapefiles are read as the geometry cache reads them; the hash is of the
	// input file's bytes either way, as the geometry source registry records.
	// GeoJSON is decoded a feature at a time: the 2001 output areas are larger
	// than the longest string V8 can hold.
	const shapefile = inputPath.toLowerCase().endsWith(".shp")
		? readShapefileFeatures(inputPath)
		: undefined;
	const collection: GeoJsonFeatures = shapefile
		? { type: "FeatureCollection", features: shapefile }
		: parseGeoJsonFeatures(content);
	if (collection.type !== "FeatureCollection") {
		throw new Error(
			`${crosswalkId}: ${source.input} is not a FeatureCollection.`,
		);
	}
	const substitutions = source.substitutions?.length
		? loadSubstitutions(
				repositoryRoot,
				geometrySources,
				identity,
				source.substitutions,
				featureProperties(shapefile, content).flatMap((properties) => {
					const code = (
						properties as Record<string, unknown> | null | undefined
					)?.[source.codeProperty];
					return typeof code === "string" ? [code.trim()] : [];
				}),
			)
		: [];
	const substituted = (code: string) =>
		substitutions.find(({ geometries }) => geometries.has(code));
	const polygonsByCode = new Map<string, Polygon[]>();
	for (const { geometries } of substitutions)
		for (const [code, geometry] of geometries)
			if (!codePattern || codePattern.test(code))
				polygonsByCode.set(
					code,
					toPolygons(geometry, `${code} substituted geometry`),
				);
	let index = -1;
	for (const item of collection.features) {
		index += 1;
		const feature = item as
			{ properties?: unknown; geometry?: unknown } | null | undefined;
		const code = (
			feature?.properties as Record<string, unknown> | null | undefined
		)?.[source.codeProperty];
		if (typeof code !== "string" || code.trim().length === 0) {
			throw new Error(
				`${crosswalkId}: ${source.input} feature ${index} has no ${source.codeProperty}.`,
			);
		}
		if (codePattern && !codePattern.test(code)) continue;
		if (substituted(code.trim())) continue;
		if (
			typeof feature?.geometry !== "object" ||
			feature.geometry === null
		) {
			throw new Error(
				`${crosswalkId}: ${source.input} feature ${index} (${code}) has no geometry.`,
			);
		}
		const corrected = offsets
			.filter((offset) => appliesTo(offset, code))
			.reduce(
				(geometry, offset) => offsetGeometry(offset, geometry),
				restoreEnclosedHoles(
					feature.geometry as { type: string; coordinates?: unknown },
				),
			);
		const polygons = polygonsByCode.get(code.trim()) ?? [];
		polygons.push(
			...toPolygons(
				applyReversedOffsets(
					repositoryRoot,
					source.reversedOffsets ?? [],
					code.trim(),
					toWgs84Geometry(corrected, source.crs),
				),
				`${source.input} feature ${index} geometry`,
			),
		);
		polygonsByCode.set(code.trim(), polygons);
	}
	const geometries = new Map<string, AreaGeometry>();
	for (const code of [...polygonsByCode.keys()].sort()) {
		const geometry = polygonsByCode.get(code) as MultiPolygon;
		const bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
		const pieces = geometry.map((polygon) => {
			const pieceBounds = boundsOf([polygon]);
			bounds[0] = Math.min(bounds[0], pieceBounds[0]);
			bounds[1] = Math.min(bounds[1], pieceBounds[1]);
			bounds[2] = Math.max(bounds[2], pieceBounds[2]);
			bounds[3] = Math.max(bounds[3], pieceBounds[3]);
			return { geometry: polygon, bounds: pieceBounds };
		});
		geometries.set(code, {
			pieces,
			bounds,
			areaM2: multiPolygonAreaM2(geometry),
		});
	}
	return {
		geometries,
		provenance: {
			input: source.input,
			inputHash: sha256(content),
			...geometryProvenance(source.crs),
			...(offsets.length > 0 ||
			substitutions.length > 0 ||
			(source.reversedOffsets?.length ?? 0) > 0
				? {
						corrections: [
							...offsets.map(({ id, description }) => ({
								id,
								description,
							})),
							...substitutionProvenance(
								geometrySources,
								source.substitutions ?? [],
							),
							...reversedOffsetProvenance(
								source.reversedOffsets ?? [],
							),
						],
					}
				: {}),
		},
	};
};

/**
 * Reuse decoded releases within one build's immutable source snapshot.
 * Both release count and retained coordinate count are bounded. Oversized
 * releases are returned to their caller but are never retained here.
 */
export class RawGeometryCache {
	private readonly entries = new Map<
		string,
		{
			sources: GeometrySourceLookup;
			value: ReturnType<typeof readGeometries>;
			vertices: number;
		}
	>();
	private retainedVertices = 0;
	private hits = 0;
	private loads = 0;

	private readonly maxReleases: number;
	private readonly maxVertices: number;
	constructor(maxReleases = 2, maxVertices = 1_000_000) {
		this.maxReleases = maxReleases;
		this.maxVertices = maxVertices;

		if (
			!Number.isSafeInteger(maxReleases) ||
			maxReleases < 0 ||
			!Number.isSafeInteger(maxVertices) ||
			maxVertices < 0
		)
			throw new Error(
				"Geometry cache limits must be non-negative integers.",
			);
	}

	stats() {
		return {
			hits: this.hits,
			loads: this.loads,
			releases: this.entries.size,
			vertices: this.retainedVertices,
		};
	}

	readonly read: typeof readGeometries = (
		root,
		id,
		endpoint,
		sources,
		pattern,
	) => {
		const key = JSON.stringify([
			root,
			endpoint.geography,
			endpoint.boundaryRelease,
			pattern?.source,
			pattern?.flags,
		]);
		const cached = this.entries.get(key);
		if (cached?.sources === sources) {
			this.entries.delete(key);
			this.entries.set(key, cached);
			this.hits++;
			return cached.value;
		}
		const value = readGeometries(root, id, endpoint, sources, pattern);
		this.loads++;
		let vertices = 0;
		for (const area of value.geometries.values())
			for (const piece of area.pieces)
				for (const ring of piece.geometry) vertices += ring.length;
		if (cached) {
			this.entries.delete(key);
			this.retainedVertices -= cached.vertices;
		}
		if (this.maxReleases === 0 || vertices > this.maxVertices) return value;
		while (
			this.entries.size >= this.maxReleases ||
			this.retainedVertices + vertices > this.maxVertices
		) {
			const oldest = this.entries.entries().next().value;
			if (!oldest) break;
			this.entries.delete(oldest[0]);
			this.retainedVertices -= oldest[1].vertices;
		}
		this.entries.set(key, { sources, value, vertices });
		this.retainedVertices += vertices;
		return value;
	};
}
