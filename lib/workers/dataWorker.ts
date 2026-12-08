import {
	filterDatasetPayloadForLocation,
	type DatasetLocationFilter,
} from "../data/datasetLocationFilter";
import {
	decodeCompactPayload,
	decodeDataColumns,
} from "@uk-data-atlas/catalogue/compactPayload";
import { mergeDatasetPayloads } from "../data/mergeDatasetPayloads";
import { BOUNDARY_TYPES } from "../data/boundaries/catalog";
import { PayloadCache } from "./payloadCache";

interface Req {
	id: number;
	url: string;
	filter?: DatasetLocationFilter;
	chunkUrls?: readonly string[];
}

interface CancelReq {
	type: "cancel";
	id: number;
}

const controllers = new Map<number, AbortController>();

const isAbortError = (error: unknown) =>
	error instanceof DOMException && error.name === "AbortError";

/** About 32 MB of JSON text, so a few national payloads at most. */
const PAYLOAD_CACHE_BUDGET = 32 * 1024 * 1024;
const payloads = new PayloadCache(PAYLOAD_CACHE_BUDGET);

/** A payload and the length of its JSON text. */
const fetchJson = async (
	url: string,
	signal?: AbortSignal,
): Promise<{ value: unknown; size: number }> => {
	const response = await fetch(url, { signal });
	if (!response.ok)
		throw new Error(`${response.status} ${response.statusText}`);
	const text = await response.text();
	return { value: JSON.parse(text), size: text.length };
};

/** What a request's unfiltered payload depends on. */
const payloadKey = (
	url: string,
	chunkUrls: readonly string[] | undefined,
	filter: DatasetLocationFilter | undefined,
) =>
	chunkUrls && chunkUrls.length > 0
		? `${chunkUrls.join(",")}|${JSON.stringify(filter?.payloadLayout ?? null)}`
		: url;

/** A request's payload before the location filter, fetched or remembered. */
const loadPayload = async (
	url: string,
	chunkUrls: readonly string[] | undefined,
	filter: DatasetLocationFilter | undefined,
	signal: AbortSignal,
): Promise<unknown> => {
	const key = payloadKey(url, chunkUrls, filter);
	const cached = payloads.get(key);
	if (cached !== undefined) return cached;
	let payload: unknown;
	let size: number;
	try {
		if (chunkUrls && chunkUrls.length > 0) {
			const chunks = await Promise.all(
				chunkUrls.map((chunkUrl) => fetchJson(chunkUrl, signal)),
			);
			// A chunk's records are columns, expanded before the chunks'
			// code-keyed maps are merged.
			payload = mergeDatasetPayloads(
				chunks.map((chunk) => decodeDataColumns(chunk.value)),
				filter?.payloadLayout,
			);
			size = chunks.reduce((total, chunk) => total + chunk.size, 0);
		} else {
			({ value: payload, size } = await fetchJson(url, signal));
		}
	} catch (chunkError) {
		if (isAbortError(chunkError)) throw chunkError;
		if (!chunkUrls?.length) throw chunkError;
		console.warn(
			"[data] Region chunks unavailable; using the complete dataset:",
			chunkError,
		);
		({ value: payload, size } = await fetchJson(url, signal));
	}
	payloads.set(key, payload, size);
	return payload;
};

interface Res {
	id: number;
	data?: unknown;
	error?: string;
}

const BOUNDARY_TYPE_SET = new Set<string>(BOUNDARY_TYPES);

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isDatasetLocationFilter = (
	value: unknown,
): value is DatasetLocationFilter =>
	isRecord(value) &&
	typeof value.location === "string" &&
	typeof value.boundaryType === "string" &&
	BOUNDARY_TYPE_SET.has(value.boundaryType) &&
	(value.payloadLayout === undefined || isRecord(value.payloadLayout)) &&
	(value.includeLocationPopulationSummary === undefined ||
		typeof value.includeLocationPopulationSummary === "boolean");

const hasValidId = (value: unknown): value is Record<string, unknown> =>
	isRecord(value) &&
	typeof value.id === "number" &&
	Number.isSafeInteger(value.id) &&
	value.id >= 0;

const isCancelRequest = (value: unknown): value is CancelReq =>
	hasValidId(value) && value.type === "cancel";

const isWorkerRequest = (value: unknown): value is Req => {
	if (!hasValidId(value)) return false;
	return (
		value.type === undefined &&
		typeof value.url === "string" &&
		(value.filter === undefined || isDatasetLocationFilter(value.filter)) &&
		(value.chunkUrls === undefined ||
			(Array.isArray(value.chunkUrls) &&
				value.chunkUrls.every((url) => typeof url === "string")))
	);
};

self.addEventListener("message", async (e: MessageEvent<unknown>) => {
	if (isCancelRequest(e.data)) {
		controllers.get(e.data.id)?.abort();
		return;
	}
	if (!isWorkerRequest(e.data)) return;
	const { id, url, filter, chunkUrls } = e.data;
	const controller = new AbortController();
	controllers.set(id, controller);
	try {
		const payload = await loadPayload(
			url,
			chunkUrls,
			filter,
			controller.signal,
		);
		const data = decodeCompactPayload(
			await filterDatasetPayloadForLocation(payload, filter),
		);
		if (controller.signal.aborted) return;
		(self as unknown as Worker).postMessage({ id, data } satisfies Res);
	} catch (err: unknown) {
		if (isAbortError(err)) return;
		const msg = err instanceof Error ? err.message : String(err);
		(self as unknown as Worker).postMessage({
			id,
			error: msg,
		} satisfies Res);
	} finally {
		controllers.delete(id);
	}
});
