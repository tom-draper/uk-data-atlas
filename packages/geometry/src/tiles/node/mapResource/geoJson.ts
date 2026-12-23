import { gzipSync } from "node:zlib";
import type { GeoJsonGeometry } from "@uk-data-atlas/geography";
import { sha256 } from "@uk-data-atlas/artifacts";

/**
 * One tier of a boundary release as a GeoJSON FeatureCollection, the form most
 * tools open without a library: QGIS, geopandas, Mapshaper, a browser.
 *
 * It carries the same features as the GeoParquet download of the tier, with
 * the same ids, so the two are interchangeable. Coordinates are written to six
 * decimal places, about 0.1 m, well inside the generalisation of every
 * release. Returns a gzip encoding; the hash and size describe the GeoJSON
 * itself, which is what a client receives once it is decoded.
 */

const DECIMALS = 1e6;

const round = (value: number) => Math.round(value * DECIMALS) / DECIMALS;

const roundCoordinates = (value: unknown): unknown =>
	typeof value === "number"
		? round(value)
		: Array.isArray(value)
			? value.map(roundCoordinates)
			: value;

export const buildGeoJsonBody = (
	features: Iterable<{
		id: number;
		code: string;
		name: string;
		geometry: GeoJsonGeometry;
	}>,
	metadata: { mapResource: string; tier: string; attribution: string },
): Buffer => {
	// Each feature is its own chunk, so the largest release never has to be
	// one JavaScript string.
	const opening = Buffer.from(
		`{"type":"FeatureCollection","name":${JSON.stringify(metadata.mapResource)},"tier":${JSON.stringify(metadata.tier)},"attribution":${JSON.stringify(metadata.attribution)},"features":[`,
	);
	const written = Array.from(features, (feature) => ({
		id: feature.id,
		body: Buffer.from(
			JSON.stringify({
				type: "Feature",
				id: feature.id,
				properties: {
					id: feature.id,
					code: feature.code,
					name: feature.name,
				},
				geometry: {
					type: feature.geometry.type,
					coordinates: roundCoordinates(feature.geometry.coordinates),
				},
			}),
		),
	}));
	// In id order, as the GeoParquet rows are, so the two list the same
	// features in the same order.
	written.sort((left, right) => left.id - right.id);
	const comma = Buffer.from(",");
	return Buffer.concat([
		opening,
		...written.flatMap(({ body }, index) =>
			index === 0 ? [body] : [comma, body],
		),
		Buffer.from("]}\n"),
	]);
};

export const buildGeoJson = (
	...args: Parameters<typeof buildGeoJsonBody>
): { gzipped: Buffer; bytes: number; contentHash: string } => {
	const body = buildGeoJsonBody(...args);
	return {
		// Level 9 took five times as long as 6 to save under half a percent.
		gzipped: gzipSync(body, { level: 6 }),
		bytes: body.length,
		contentHash: sha256(body),
	};
};
