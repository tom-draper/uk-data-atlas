import { ApiError, POINT_BATCH, mapLimit, pointBatch } from "./api";
import { withRetry, type Outcome, type PlacedRow } from "./locate";
import type { Table } from "./table";
import type { PointEntry } from "./types";

/**
 * Finds the areas each row's coordinates fall in, through the API's point
 * batch lookup. Each distinct point is sent once, however many rows hold it.
 */

/** Tokens one batch costs, whatever it asks about. */
export const POINT_BATCH_COST = 10;

/** How a file gives its locations. */
export type CoordinateMode = "lngLat" | "eastingNorthing" | "gridRef";

export const COORDINATE_MODES: { id: CoordinateMode; label: string }[] = [
	{ id: "lngLat", label: "Longitude and latitude" },
	{ id: "eastingNorthing", label: "Easting and northing" },
	{ id: "gridRef", label: "OS grid reference" },
];

/**
 * The columns holding a file's locations. `x` is longitude or easting, `y`
 * latitude or northing. A grid reference is one column, `x`.
 */
export interface CoordinateColumns {
	mode: CoordinateMode;
	x: number;
	y?: number;
}

const crsOf = (mode: CoordinateMode) =>
	mode === "lngLat" ? "EPSG:4326" : "EPSG:27700";

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const GRID_REF = /^[A-Z]{2}(\d\d){1,5}$/;

/** A plain decimal as the API takes it, or null. */
function decimal(value: string): string | null {
	const text = value.trim();
	return DECIMAL.test(text) ? text.replace(/^\+/, "") : null;
}

/** "TQ 300 800" as "TQ300800", or null if it is not a grid reference. */
export function gridRefKey(value: string): string | null {
	const text = value.replace(/\s+/g, "").toUpperCase();
	return GRID_REF.test(text) ? text : null;
}

/** The UK, roughly: enough to tell latitude and longitude apart. */
const inUkLat = (lat: number) => lat >= 49 && lat <= 61;
const inUkLng = (lng: number) => lng >= -9 && lng <= 2.5;

/** What one row holds, before anything is sent. */
export type ReadPoint =
	{ kind: "point"; key: string } | { kind: "blank" | "invalid" | "swapped" };

/** Reads a row's location, as the API would be sent it. */
export function readPoint(
	row: string[],
	columns: CoordinateColumns,
): ReadPoint {
	const xText = row[columns.x] ?? "";
	const yText = columns.y === undefined ? "" : (row[columns.y] ?? "");
	if (!xText.trim() && !yText.trim()) return { kind: "blank" };

	if (columns.mode === "gridRef") {
		const key = gridRefKey(xText);
		return key ? { kind: "point", key } : { kind: "invalid" };
	}
	const x = decimal(xText);
	const y = decimal(yText);
	if (x === null || y === null) return { kind: "invalid" };
	const [a, b] = [Number(x), Number(y)];

	if (columns.mode === "lngLat") {
		if (inUkLng(b) && inUkLat(a) && !(inUkLng(a) && inUkLat(b)))
			return { kind: "swapped" };
		if (Math.abs(a) > 180 || Math.abs(b) > 90) return { kind: "invalid" };
	} else {
		// Great Britain runs about 700km east and 1,250km north.
		if (a > 700_000 && b <= 700_000) return { kind: "swapped" };
		if (a < 0 || b < 0 || a > 1_000_000 || b > 1_300_000)
			return { kind: "invalid" };
	}
	return { kind: "point", key: `${x},${y}` };
}

export interface PointLookup {
	columns: CoordinateColumns;
	/** Each distinct point sent, by its key. Null if the API refused it. */
	entries: Map<string, PointEntry | null>;
}

/** A point the API refused, from its problem detail: `point 3 ("…") is…`. */
const refusedPoint = (error: unknown) => {
	if (!(error instanceof ApiError) || error.status !== 400) return null;
	const match = /^point (\d+) /.exec(error.message);
	return match ? Number(match[1]) : null;
};

/** Looks up every distinct point in the table's coordinate columns. */
export async function lookupPoints(
	table: Pick<Table, "rows">,
	columns: CoordinateColumns,
	geographies: string[],
	signal?: AbortSignal,
	onProgress: (message: string) => void = () => {},
): Promise<PointLookup> {
	const keys = new Set<string>();
	for (const row of table.rows) {
		const read = readPoint(row, columns);
		if (read.kind === "point") keys.add(read.key);
	}
	const all = [...keys];
	const batches: string[][] = [];
	for (let i = 0; i < all.length; i += POINT_BATCH)
		batches.push(all.slice(i, i + POINT_BATCH));

	const lookup: PointLookup = { columns, entries: new Map() };
	const crs = crsOf(columns.mode);
	let done = 0;
	const total = all.length.toLocaleString("en-GB");
	onProgress(`Looking up ${total} locations…`);
	await mapLimit(batches, 2, async (batch) => {
		let points = batch;
		while (points.length) {
			try {
				const result = await withRetry(
					() => pointBatch(points, geographies, crs, signal),
					signal,
					(seconds) =>
						onProgress(
							`Waiting ${seconds}s for the API's rate limit, ${done.toLocaleString("en-GB")} of ${total} locations looked up…`,
						),
				);
				for (const entry of result.points) {
					const key = points[entry.index];
					if (key) lookup.entries.set(key, entry);
				}
				break;
			} catch (error) {
				// One point the API can't read fails the batch, so drop it
				// and send the rest again.
				const index = refusedPoint(error);
				if (index === null || !points[index]) throw error;
				lookup.entries.set(points[index], null);
				points = points.filter((_, i) => i !== index);
			}
		}
		done += batch.length;
		onProgress(
			`Looked up ${done.toLocaleString("en-GB")} of ${total} locations…`,
		);
	});
	return lookup;
}

const OUTCOMES = {
	inUk: { order: 0, tone: "ok", text: "with a location in the UK" },
	outside: {
		order: 1,
		tone: "warn",
		text: "with a location outside the UK",
	},
	swapped: {
		order: 2,
		tone: "warn",
		text: "whose coordinates look the wrong way round, so weren't looked up",
	},
	invalid: {
		order: 3,
		tone: "warn",
		text: "with coordinates we couldn't read",
	},
	blank: { order: 4, tone: "info", text: "with no coordinates" },
} satisfies Record<string, Outcome>;

/** Each row's location, as the lookup placed it. */
export function placePoints(
	table: Pick<Table, "rows">,
	lookup: PointLookup,
): PlacedRow[] {
	return table.rows.map((row) => {
		const read = readPoint(row, lookup.columns);
		if (read.kind === "blank")
			return { outcome: OUTCOMES.blank, status: "no coordinates" };
		if (read.kind === "swapped")
			return { outcome: OUTCOMES.swapped, status: "swapped" };
		const entry =
			read.kind === "point" ? lookup.entries.get(read.key) : undefined;
		if (!entry)
			return { outcome: OUTCOMES.invalid, status: "not coordinates" };
		if (!entry.country?.code)
			return { outcome: OUTCOMES.outside, status: "outside the UK" };
		return {
			outcome: OUTCOMES.inUk,
			status: "found",
			results: entry.results,
		};
	});
}
