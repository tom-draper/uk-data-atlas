import { parsePostcode } from "@uk-data-atlas/geography";
import { ApiError, POSTCODE_BATCH, mapLimit, postcodeBatch } from "./api";
import { freeHeader, type Table } from "./table";
import type { PostcodeEntry, ReleaseRef } from "./types";

/**
 * Finds the areas each postcode in a column falls in, through the API's
 * batch lookup, and writes them as new columns. Each distinct postcode is
 * sent once, however many rows hold it.
 */

/** The geographies offered, in the order shown. The API takes up to four. */
export const POSTCODE_GEOGRAPHIES: { id: string; label: string }[] = [
	{ id: "localAuthority", label: "Local authority" },
	{ id: "ward", label: "Ward" },
	{ id: "constituency", label: "Westminster constituency" },
	{ id: "region", label: "Region (England)" },
	{ id: "lsoa", label: "LSOA (England and Wales)" },
	{ id: "msoa", label: "MSOA (England and Wales)" },
	{ id: "outputArea", label: "Output area (England and Wales)" },
	{ id: "dataZone", label: "Data zone (Scotland)" },
	{ id: "intermediateZone", label: "Intermediate zone (Scotland)" },
	{ id: "parish", label: "Parish (England)" },
	{ id: "seneddConstituency", label: "Senedd constituency" },
	{
		id: "scottishParliamentaryConstituency",
		label: "Scottish Parliament constituency",
	},
	{ id: "policeForceArea", label: "Police force area" },
	{ id: "integratedCareBoard", label: "Integrated care board (England)" },
];

export const MAX_POSTCODE_GEOGRAPHIES = 4;
export const DEFAULT_POSTCODE_GEOGRAPHIES = [
	"localAuthority",
	"constituency",
	"lsoa",
];

/** "SW1A 1AA" as the lookup keys it, or null if it is not a unit postcode. */
export function postcodeKey(value: string): string | null {
	const parsed = parsePostcode(value.trim());
	return parsed?.kind === "unit" ? parsed.compact : null;
}

export const geographyHeader = (geography: string) =>
	geography.replace(/([a-z\d])([A-Z])/g, "$1_$2").toLowerCase();

export interface PostcodeLookup {
	geographies: string[];
	/** Each distinct postcode sent, by its compact form. */
	entries: Map<string, PostcodeEntry>;
	releases: ReleaseRef[];
	source: { title: string; attribution: string[] } | null;
}

const wait = (seconds: number, signal?: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		const timer = setTimeout(resolve, seconds * 1000);
		signal?.addEventListener(
			"abort",
			() => {
				clearTimeout(timer);
				reject(signal.reason);
			},
			{ once: true },
		);
	});

/** Retries a request the rate limit turned away, a few times. */
async function withRetry<T>(
	task: () => Promise<T>,
	signal: AbortSignal | undefined,
	onWait: (seconds: number) => void,
): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await task();
		} catch (error) {
			if (
				!(error instanceof ApiError) ||
				error.status !== 429 ||
				attempt >= 5
			)
				throw error;
			const seconds = Math.min(error.retryAfter ?? 5, 60);
			onWait(seconds);
			await wait(seconds, signal);
		}
	}
}

/** Looks up every distinct postcode in `values`, in batches. */
export async function lookupPostcodes(
	values: string[],
	geographies: string[],
	signal?: AbortSignal,
	onProgress: (message: string) => void = () => {},
): Promise<PostcodeLookup> {
	const keys = [
		...new Set(
			values
				.map(postcodeKey)
				.filter((key): key is string => key !== null),
		),
	];
	const batches: string[][] = [];
	for (let i = 0; i < keys.length; i += POSTCODE_BATCH)
		batches.push(keys.slice(i, i + POSTCODE_BATCH));

	const lookup: PostcodeLookup = {
		geographies,
		entries: new Map(),
		releases: [],
		source: null,
	};
	let done = 0;
	const total = keys.length.toLocaleString("en-GB");
	onProgress(`Looking up ${total} postcodes…`);
	await mapLimit(batches, 2, async (batch) => {
		const result = await withRetry(
			() => postcodeBatch(batch, geographies, signal),
			signal,
			(seconds) =>
				onProgress(
					`Waiting ${seconds}s for the API's rate limit, ${done.toLocaleString("en-GB")} of ${total} postcodes looked up…`,
				),
		);
		for (const entry of result.postcodes) {
			const key = batch[entry.index];
			if (key) lookup.entries.set(key, entry);
		}
		if (!lookup.releases.length) lookup.releases = result.releases;
		lookup.source ??= result.source;
		done += batch.length;
		onProgress(
			`Looked up ${done.toLocaleString("en-GB")} of ${total} postcodes…`,
		);
	});
	return lookup;
}

/** What happened to one row's postcode, in words for the status column. */
function rowStatus(value: string, entry: PostcodeEntry | undefined): string {
	if (!value.trim()) return "no postcode";
	if (!entry) return "not a postcode";
	switch (entry.status) {
		case "placed":
			return entry.postcode?.status === "terminated"
				? `terminated${entry.postcode.terminated ? ` ${entry.postcode.terminated}` : ""}`
				: "found";
		case "not-found":
			return "not found";
		case "not-served":
			return "Northern Ireland, not available";
		case "not-placed":
			return "no location";
		case "invalid":
			return "not a postcode";
	}
}

export interface PostcodeColumns {
	names: boolean;
	status: boolean;
}

export interface PostcodeTable {
	headers: string[];
	rows: string[][];
	/** The column of codes added for each geography. */
	codeColumns: Record<string, number>;
}

/** The table with code, and optionally name and status, columns added. */
export function postcodeTable(
	table: Pick<Table, "headers" | "rows">,
	column: number,
	lookup: PostcodeLookup,
	options: PostcodeColumns,
): PostcodeTable {
	const headers = [...table.headers];
	const add = (wanted: string) => {
		const header = freeHeader(headers, wanted);
		headers.push(header);
		return headers.length - 1;
	};
	const codeColumns: Record<string, number> = {};
	const added: {
		geography: string;
		field: "code" | "name";
	}[] = [];
	for (const geography of lookup.geographies) {
		codeColumns[geography] = add(`${geographyHeader(geography)}_code`);
		added.push({ geography, field: "code" });
		if (options.names) {
			add(`${geographyHeader(geography)}_name`);
			added.push({ geography, field: "name" });
		}
	}
	if (options.status) add("postcode_status");

	const rows = table.rows.map((row) => {
		const value = row[column] ?? "";
		const key = postcodeKey(value);
		const entry = key ? lookup.entries.get(key) : undefined;
		const cells = added.map(({ geography, field }) => {
			const result = entry?.results?.find(
				(item) => item.geography === geography,
			);
			return (result?.matches ?? [])
				.map((match) => match[field])
				.join("; ");
		});
		if (options.status) cells.push(rowStatus(value, entry));
		return [
			...row,
			...Array(table.headers.length - row.length).fill(""),
			...cells,
		];
	});
	return { headers, rows, codeColumns };
}

export interface PostcodeSummary {
	rows: number;
	found: number;
	terminated: number;
	notFound: number;
	invalid: number;
	notServed: number;
	blank: number;
	/** Rows placed in an area, and why the rest weren't, by geography. */
	geographies: {
		geography: string;
		matched: number;
		problems: Record<string, number>;
	}[];
}

/** Counts rows, not distinct postcodes, since rows are what users see. */
export function summarisePostcodes(
	table: Pick<Table, "rows">,
	column: number,
	lookup: PostcodeLookup,
): PostcodeSummary {
	const summary: PostcodeSummary = {
		rows: table.rows.length,
		found: 0,
		terminated: 0,
		notFound: 0,
		invalid: 0,
		notServed: 0,
		blank: 0,
		geographies: lookup.geographies.map((geography) => ({
			geography,
			matched: 0,
			problems: {},
		})),
	};
	for (const row of table.rows) {
		const value = row[column] ?? "";
		if (!value.trim()) {
			summary.blank++;
			continue;
		}
		const key = postcodeKey(value);
		const entry = key ? lookup.entries.get(key) : undefined;
		if (!entry || entry.status === "invalid") summary.invalid++;
		else if (entry.status === "not-served") summary.notServed++;
		else if (entry.status !== "placed") summary.notFound++;
		else {
			summary.found++;
			if (entry.postcode?.status === "terminated") summary.terminated++;
		}
		if (entry?.status !== "placed") continue;
		for (const target of summary.geographies) {
			const result = entry.results?.find(
				(item) => item.geography === target.geography,
			);
			const status = result?.status ?? "missing";
			if (status === "matched") target.matched++;
			else target.problems[status] = (target.problems[status] ?? 0) + 1;
		}
	}
	return summary;
}
