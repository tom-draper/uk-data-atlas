import { parsePostcode } from "@uk-data-atlas/geography";
import { POSTCODE_BATCH, mapLimit, postcodeBatch } from "./api";
import { withRetry, type Outcome, type PlacedRow } from "./locate";
import type { Table } from "./table";
import type { PostcodeEntry, ReleaseRef } from "./types";

/**
 * Finds the areas each postcode in a column falls in, through the API's
 * batch lookup. Each distinct postcode is sent once, however many rows hold
 * it.
 */

/** Tokens one batch costs for each geography asked about. */
export const POSTCODE_BATCH_COST = 5;

/** "SW1A 1AA" as the lookup keys it, or null if it is not a unit postcode. */
export function postcodeKey(value: string): string | null {
	const parsed = parsePostcode(value.trim());
	return parsed?.kind === "unit" ? parsed.compact : null;
}

export interface PostcodeLookup {
	geographies: string[];
	/** Each distinct postcode sent, by its compact form. */
	entries: Map<string, PostcodeEntry>;
	releases: ReleaseRef[];
	source: { title: string; attribution: string[] } | null;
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

const OUTCOMES = {
	found: { order: 0, tone: "ok", text: "with a postcode we found" },
	terminated: {
		order: 1,
		tone: "info",
		text: "with a postcode no longer in use, placed where it was",
	},
	notFound: {
		order: 2,
		tone: "warn",
		text: "with a postcode that isn't in the ONS Postcode Directory",
	},
	notServed: {
		order: 3,
		tone: "warn",
		text: "in Northern Ireland, whose postcodes we're not licensed to serve",
	},
	invalid: {
		order: 4,
		tone: "warn",
		text: "that don't hold a full postcode",
	},
	blank: { order: 5, tone: "info", text: "with no postcode" },
} satisfies Record<string, Outcome>;

/** What the lookup made of one row's postcode. */
function placePostcode(value: string, entry?: PostcodeEntry): PlacedRow {
	if (!value.trim())
		return { outcome: OUTCOMES.blank, status: "no postcode" };
	switch (entry?.status) {
		case "placed":
			return entry.postcode?.status === "terminated"
				? {
						outcome: OUTCOMES.terminated,
						status: `terminated${entry.postcode.terminated ? ` ${entry.postcode.terminated}` : ""}`,
						results: entry.results ?? [],
					}
				: {
						outcome: OUTCOMES.found,
						status: "found",
						results: entry.results ?? [],
					};
		case "not-found":
			return { outcome: OUTCOMES.notFound, status: "not found" };
		case "not-placed":
			return { outcome: OUTCOMES.notFound, status: "no location" };
		case "not-served":
			return {
				outcome: OUTCOMES.notServed,
				status: "Northern Ireland, not available",
			};
		default:
			return { outcome: OUTCOMES.invalid, status: "not a postcode" };
	}
}

/** Each row's postcode, as the lookup placed it. */
export function placePostcodes(
	table: Pick<Table, "rows">,
	column: number,
	lookup: PostcodeLookup,
): PlacedRow[] {
	return table.rows.map((row) => {
		const value = row[column] ?? "";
		const key = postcodeKey(value);
		return placePostcode(value, key ? lookup.entries.get(key) : undefined);
	});
}
