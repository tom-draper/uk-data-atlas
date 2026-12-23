import { readAtlasAssetText } from "@uk-data-atlas/atlas-db";

/**
 * The most JSON text, in characters, whose parsed pages are kept. There are
 * hundreds of place pages, over 100MB of JSON together, and a crawler asks for
 * them all. Parsed pages take more memory than their text.
 */
const MAX_LENGTH = 24 * 1024 * 1024;

type Read = { page: Promise<unknown>; length: number };

/** Least recently used first. A page still being read has no length yet. */
const reads = new Map<string, Read>();
let kept = 0;

const forget = (id: string, read: Read) => {
	if (reads.get(id) !== read) return;
	reads.delete(id);
	kept -= read.length;
};

const keep = (id: string, read: Read, length: number) => {
	read.length = length;
	kept += length;
	for (const [other, { length: size }] of reads) {
		if (kept <= MAX_LENGTH) break;
		if (other !== id && size > 0) forget(other, reads.get(other)!);
	}
};

/**
 * A page from the shared database. Recently read pages are kept, and requests
 * for a page being read share that read. A failed read is not remembered, so a
 * later request retries.
 */
export function readAtlasPage<T>(id: string): Promise<T> {
	if (!/^[A-Za-z0-9-]+$/.test(id))
		return Promise.reject(new Error(`Invalid atlas page id ${id}`));
	const known = reads.get(id);
	if (known) {
		reads.delete(id);
		reads.set(id, known);
		return known.page as Promise<T>;
	}
	const read: Read = {
		length: 0,
		page: Promise.resolve()
			.then(() => readAtlasAssetText(process.cwd(), "pages", id))
			.then((text) => {
				const page: unknown = JSON.parse(text);
				keep(id, read, text.length);
				return page;
			})
			.catch((error: unknown) => {
				forget(id, read);
				throw error;
			}),
	};
	reads.set(id, read);
	return read.page as Promise<T>;
}
