import { closeSync, openSync, readFileSync, readSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import {
	readStoredAtlasDataset,
	readVersionedAtlasDataset,
} from "@uk-data-atlas/catalogue/node";
import { buildDirectory } from "@uk-data-atlas/atlas-db";

/**
 * A catalogue payload's entries, cut from its JSON text rather than parsed.
 * A payload is up to 36MB, so parsing one to send a single year holds several
 * times that. Where each entry sits is found once and kept. The website build
 * exports the payloads as files (`scripts/export-website-data.mts`), so a
 * request then reads only the bytes it sends.
 */

/** Where each entry's `"key":value` text starts and ends, in `JSON.parse` order. */
export type PayloadEntries = ReadonlyMap<
	string,
	readonly [start: number, end: number]
>;

const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const COMMA = 0x2c;
const OPEN_BRACE = 0x7b;
const CLOSE_BRACE = 0x7d;
const OPEN_BRACKET = 0x5b;
const CLOSE_BRACKET = 0x5d;

/** The index of the quote that ends the string opened at `open`. */
const stringEnd = (json: Uint8Array, open: number) => {
	for (let at = open + 1; at < json.length; at++) {
		if (json[at] === BACKSLASH) at++;
		else if (json[at] === QUOTE) return at;
	}
	throw new Error("The payload holds an unfinished string.");
};

/** Find the entries of valid JSON text holding one object. */
export function payloadEntries(json: Buffer): PayloadEntries {
	const spans: [string, readonly [number, number]][] = [];
	let depth = 0;
	let start = -1;
	let key = "";
	const finish = (end: number) => {
		if (start !== -1) spans.push([key, [start, end]]);
		start = -1;
	};
	for (let at = 0; at < json.length; at++) {
		switch (json[at]) {
			case QUOTE: {
				const end = stringEnd(json, at);
				if (depth === 1 && start === -1) {
					start = at;
					key = JSON.parse(json.toString("utf8", at, end + 1));
				}
				at = end;
				break;
			}
			case OPEN_BRACE:
			case OPEN_BRACKET:
				if (depth === 0 && json[at] !== OPEN_BRACE)
					throw new Error("The payload is not an object.");
				depth++;
				break;
			case CLOSE_BRACE:
			case CLOSE_BRACKET:
				if (depth === 1) finish(at);
				depth--;
				break;
			case COMMA:
				if (depth === 1) finish(at);
		}
	}
	// An object lists whole-number keys first, as the parsed payload would.
	return new Map(Object.entries(Object.fromEntries(spans)));
}

/** The JSON text of the entries `keys` names, in the payload's order. */
export function joinPayloadEntries(
	entries: PayloadEntries,
	keys: readonly string[],
	read: (start: number, end: number) => Uint8Array,
): Buffer<ArrayBuffer> {
	const wanted = new Set(keys);
	const parts: Uint8Array[] = [];
	for (const [key, [start, end]] of entries)
		if (wanted.has(key))
			parts.push(
				Buffer.from(parts.length === 0 ? "{" : ","),
				read(start, end),
			);
	return Buffer.concat(
		parts.length === 0 ? [Buffer.from("{}")] : [...parts, Buffer.from("}")],
	);
}

/** Entries by payload hash, so replaced data is never read through old ones. */
const known = new Map<string, PayloadEntries>();
/** More than the payloads one build holds. */
const MAX_KNOWN = 128;

const entriesOf = (sha256: string, json: () => Buffer) => {
	let entries = known.get(sha256);
	if (!entries) {
		entries = payloadEntries(json());
		known.set(sha256, entries);
		if (known.size > MAX_KNOWN) known.delete(known.keys().next().value!);
	}
	return entries;
};

/** The payload's JSON from the database, or undefined for an unknown version. */
export function readPayload(
	name: string,
	sha256: string,
): Buffer<ArrayBuffer> | undefined {
	const stored = readStoredAtlasDataset(process.cwd(), name, sha256);
	if (stored) return gunzipSync(stored.gzip);
	const json = readVersionedAtlasDataset(process.cwd(), name, sha256);
	return json === undefined ? undefined : Buffer.from(json);
}

const openExported = (name: string, sha256: string) => {
	try {
		return openSync(
			join(
				/* turbopackIgnore: true */ buildDirectory(process.cwd()),
				"website-static/data/catalogue",
				sha256,
				`${name}.json`,
			),
			"r",
		);
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT")
			return undefined;
		throw error;
	}
};

/** Only the entries `keys` names, or undefined for an unknown version. */
export function readPayloadEntries(
	name: string,
	sha256: string,
	keys: readonly string[],
): Buffer<ArrayBuffer> | undefined {
	const file = openExported(name, sha256);
	if (file === undefined) {
		const json = readPayload(name, sha256);
		return (
			json &&
			joinPayloadEntries(
				entriesOf(sha256, () => json),
				keys,
				(start, end) => json.subarray(start, end),
			)
		);
	}
	try {
		return joinPayloadEntries(
			entriesOf(sha256, () =>
				readFileSync(/* turbopackIgnore: true */ file),
			),
			keys,
			(start, end) => {
				const bytes = Buffer.allocUnsafe(end - start);
				for (let at = 0; at < bytes.length;) {
					const count = readSync(
						file,
						bytes,
						at,
						bytes.length - at,
						start + at,
					);
					if (count === 0)
						throw new Error(`The exported ${name} is cut short.`);
					at += count;
				}
				return bytes;
			},
		);
	} finally {
		closeSync(file);
	}
}
