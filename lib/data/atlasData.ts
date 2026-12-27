import { withCDN } from "./cdn";

/** Cacheable browser URLs backed by the shared compiled SQLite database. */
export const ATLAS_LOOKUPS_PATH = "/data/atlas-lookups";
export const ATLAS_PAGES_PATH = "/data/atlas-pages";

const ID = /^[A-Za-z0-9-]+$/;
const checked = (id: string) => {
	if (!ID.test(id)) throw new Error(`Invalid atlas data id ${id}`);
	return id;
};

/**
 * The content hash of each lookup when the website was built. Unused in
 * development, where the data can be rebuilt under a running server.
 */
const LOOKUP_HASHES: Readonly<Record<string, string>> =
	process.env.NODE_ENV === "production"
		? JSON.parse(process.env.NEXT_PUBLIC_ATLAS_LOOKUP_HASHES ?? "{}")
		: {};

/** A lookup's address without its hash, which browsers revalidate. */
const currentLookupUrl = (id: string) =>
	withCDN(`${ATLAS_LOOKUPS_PATH}/${checked(id)}.json`);

/**
 * One of the lookups, such as `boundary-mappings`, as the website serves it.
 * The URL names the content, so browsers keep it without asking again.
 */
export const atlasLookupUrl = (id: string) => {
	const hash = LOOKUP_HASHES[checked(id)];
	return hash
		? `${ATLAS_LOOKUPS_PATH}/${hash}/${id}.json`
		: currentLookupUrl(id);
};

/**
 * Fetch a lookup in the browser or a worker. A page left open while the data
 * is replaced names a version no longer served, so it reads the current one.
 */
export async function fetchAtlasLookup(id: string): Promise<Response> {
	const url = atlasLookupUrl(id);
	const response = await fetch(url);
	const current = currentLookupUrl(id);
	return response.status === 404 && url !== current
		? fetch(current)
		: response;
}

/** One of the pages, such as `places-index`, as the website serves it. */
export const atlasPageUrl = (id: string) =>
	withCDN(`${ATLAS_PAGES_PATH}/${checked(id)}.json`);

/** Fetch a page in the browser. Server code reads it with `readAtlasPage`. */
export async function fetchAtlasPage<T>(id: string): Promise<T> {
	const response = await fetch(atlasPageUrl(id));
	if (!response.ok)
		throw new Error(`Atlas page ${id}: HTTP ${response.status}`);
	return response.json() as Promise<T>;
}
