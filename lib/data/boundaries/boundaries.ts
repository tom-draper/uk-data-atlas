import { BoundaryGeojson } from "@lib/types";
import { PayloadCache } from "@/lib/workers/payloadCache";
import {
	decodeBoundaryProperties,
	type BoundaryPropertyPartFile,
} from "@uk-data-atlas/datasets";
import type { BoundaryYear } from "./catalog";

export { BOUNDARY_CATALOG } from "./catalog";
export type { BoundaryType, BoundaryYear } from "./catalog";
export { getProp } from "@uk-data-atlas/datasets";
export { filterFeatures } from "./filter";

export type WardYear = BoundaryYear<"ward">;
export type ConstituencyYear = BoundaryYear<"constituency">;
export type LocalAuthorityYear = BoundaryYear<"localAuthority">;

/**
 * Budget for parsed properties sidecars, as JSON text. Charts read every
 * vintage of a geography at once, so this holds the two largest groups, LSOA
 * and ward at about 12 MB each, while visiting many geographies stays bounded.
 */
const PROPERTIES_CACHE_BUDGET = 24 * 1024 * 1024;
const PROPERTIES_CACHE = new PayloadCache(PROPERTIES_CACHE_BUDGET);
const PROPERTIES_PENDING = new Map<string, Promise<unknown>>();
/**
 * What a feature read from columns counts for, near what it takes written out
 * with its keys: the text of a column file is far smaller than what it
 * decodes to.
 */
const COLUMN_FEATURE_SIZE = 90;

type PropertiesFile = { features: Record<string, unknown>[] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isPropertiesFile = (value: unknown): value is PropertiesFile =>
	isRecord(value) &&
	Array.isArray(value.features) &&
	value.features.every(isRecord);

/**
 * Properties read as a boundary collection whose features carry no geometry,
 * so that filtering and aggregation — which only ever read properties — take
 * it unchanged wherever they would take a decoded file.
 */
const propertiesCollection = (
	features: readonly Record<string, unknown>[],
): BoundaryGeojson =>
	({
		type: "FeatureCollection",
		crs: {
			type: "name",
			properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" },
		},
		features: features.map((properties, index) => ({
			type: "Feature" as const,
			id: index + 1,
			geometry: null,
			properties,
		})),
	}) as unknown as BoundaryGeojson;

/** Fetch and decode a file once, held for as long as the cache has room. */
const fetchCached = <T>(
	path: string,
	decode: (text: string) => { data: T; size: number },
): Promise<T> => {
	const cached = PROPERTIES_CACHE.get(path) as T | undefined;
	if (cached) return Promise.resolve(cached);
	const pending = PROPERTIES_PENDING.get(path) as Promise<T> | undefined;
	if (pending) return pending;

	const promise = fetch(path)
		.then(async (response) => {
			if (!response.ok) {
				throw new Error(
					`Failed to fetch ${path}: ${response.status} ${response.statusText}`,
				);
			}
			return decode(await response.text());
		})
		.then(({ data, size }) => {
			PROPERTIES_CACHE.set(path, data, size);
			PROPERTIES_PENDING.delete(path);
			return data;
		});
	PROPERTIES_PENDING.set(path, promise);
	promise.catch(() => PROPERTIES_PENDING.delete(path));
	return promise;
};

/** The properties of every feature in a release, without its coordinates. */
export const fetchBoundaryProperties = (
	path: string,
): Promise<BoundaryGeojson> =>
	fetchCached(path, (text) => {
		const json: unknown = JSON.parse(text);
		if (!isPropertiesFile(json)) {
			throw new Error("Properties file contains no features");
		}
		return { data: propertiesCollection(json.features), size: text.length };
	});

/** One region's properties, or the whole UK's, for every release by its id. */
export type BoundaryPropertyReleases = Record<string, BoundaryGeojson>;

export const decodePropertyPart = (json: unknown): BoundaryPropertyReleases => {
	if (!isRecord(json) || !isRecord(json.releases)) {
		throw new Error("Properties file contains no releases");
	}
	return Object.fromEntries(
		Object.entries((json as BoundaryPropertyPartFile).releases).map(
			([release, columns]) => [
				release,
				propertiesCollection(decodeBoundaryProperties(columns)),
			],
		),
	);
};

export const fetchBoundaryPropertyPart = (
	path: string,
): Promise<BoundaryPropertyReleases> =>
	fetchCached(path, (text) => {
		const data = decodePropertyPart(JSON.parse(text));
		const features = Object.values(data).reduce(
			(total, release) => total + release.features.length,
			0,
		);
		return { data, size: features * COLUMN_FEATURE_SIZE };
	});
