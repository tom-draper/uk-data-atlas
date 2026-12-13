import { ApiError } from "./api";
import type { Tone } from "./diagnose";
import { freeHeader, type Table } from "./table";
import type { AreaResult } from "./types";

/**
 * What postcode and coordinate lookups share: the areas offered, retrying
 * past the rate limit, and writing each row's areas as new columns.
 */

/** The geographies offered, in the order shown. The API takes up to four. */
export const AREA_GEOGRAPHIES: { id: string; label: string }[] = [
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
	{ id: "scottishHealthBoard", label: "Health board (Scotland)" },
	{
		id: "healthAndSocialCarePartnership",
		label: "Health and social care partnership (Scotland)",
	},
];

export const MAX_AREA_GEOGRAPHIES = 4;
export const DEFAULT_AREA_GEOGRAPHIES = [
	"localAuthority",
	"constituency",
	"lsoa",
];

export const geographyLabel = (geography: string) =>
	AREA_GEOGRAPHIES.find((entry) => entry.id === geography)?.label ??
	geography;

export const geographyHeader = (geography: string) =>
	geography.replace(/([a-z\d])([A-Z])/g, "$1_$2").toLowerCase();

/** A kind of answer a row got, as the summary counts it. */
export interface Outcome {
	/** Where it is listed in the summary. */
	order: number;
	tone: Tone;
	/** Follows a row count: "12 rows" + " with a postcode we found". */
	text: string;
}

/** One row's lookup: its outcome, what its status cell says, its areas. */
export interface PlacedRow {
	outcome: Outcome;
	status: string;
	results?: AreaResult[];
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
export async function withRetry<T>(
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

/**
 * Seconds a lookup should take. The API allows a burst of 600 tokens, then
 * 10 a second, and a batch costs `cost` tokens.
 */
export function estimateSeconds(items: number, batch: number, cost: number) {
	return Math.max(0, Math.ceil(items / batch) * cost - 600) / 10;
}

export interface AreaColumns {
	names: boolean;
	status: boolean;
}

export interface AreaTable {
	headers: string[];
	rows: string[][];
	/** The column of codes added for each geography. */
	codeColumns: Record<string, number>;
}

/** The table with code, and optionally name and status, columns added. */
export function areaTable(
	table: Pick<Table, "headers" | "rows">,
	placed: PlacedRow[],
	geographies: string[],
	options: AreaColumns & { statusHeader: string },
): AreaTable {
	const headers = [...table.headers];
	const add = (wanted: string) => {
		headers.push(freeHeader(headers, wanted));
		return headers.length - 1;
	};
	const codeColumns: Record<string, number> = {};
	const added: { geography: string; field: "code" | "name" }[] = [];
	for (const geography of geographies) {
		codeColumns[geography] = add(`${geographyHeader(geography)}_code`);
		added.push({ geography, field: "code" });
		if (options.names) {
			add(`${geographyHeader(geography)}_name`);
			added.push({ geography, field: "name" });
		}
	}
	if (options.status) add(options.statusHeader);

	const rows = table.rows.map((row, index) => {
		const place = placed[index];
		const cells = added.map(({ geography, field }) => {
			const result = place?.results?.find(
				(item) => item.geography === geography,
			);
			return (result?.matches ?? [])
				.map((match) => match[field])
				.join("; ");
		});
		if (options.status) cells.push(place?.status ?? "");
		return [
			...row,
			...Array(Math.max(0, table.headers.length - row.length)).fill(""),
			...cells,
		];
	});
	return { headers, rows, codeColumns };
}

export interface AreaSummary {
	rows: number;
	/** Rows placed somewhere, which have areas to add. */
	placed: number;
	outcomes: { outcome: Outcome; rows: number }[];
	/** Rows placed in an area, and why the rest weren't, by geography. */
	geographies: {
		geography: string;
		matched: number;
		problems: Record<string, number>;
	}[];
}

/** Counts rows, not distinct inputs, since rows are what users see. */
export function summariseAreas(
	placed: PlacedRow[],
	geographies: string[],
): AreaSummary {
	const outcomes = new Map<Outcome, number>();
	const summary: AreaSummary = {
		rows: placed.length,
		placed: 0,
		outcomes: [],
		geographies: geographies.map((geography) => ({
			geography,
			matched: 0,
			problems: {},
		})),
	};
	for (const place of placed) {
		outcomes.set(place.outcome, (outcomes.get(place.outcome) ?? 0) + 1);
		if (!place.results) continue;
		summary.placed++;
		for (const target of summary.geographies) {
			const result: AreaResult | undefined = place.results.find(
				(item) => item.geography === target.geography,
			);
			const status = result?.status ?? "missing";
			if (status === "matched") target.matched++;
			else target.problems[status] = (target.problems[status] ?? 0) + 1;
		}
	}
	summary.outcomes = [...outcomes]
		.map(([outcome, rows]) => ({ outcome, rows }))
		.sort((a, b) => a.outcome.order - b.outcome.order);
	return summary;
}
