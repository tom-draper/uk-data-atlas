import type {
	PlaceIndex,
	PlaceIndexEntry,
} from "@uk-data-atlas/catalogue/place-profile";

/** Lower case words and digits alone, so accents and punctuation never matter. */
export const normalise = (text: string) =>
	text
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, " ")
		.trim();

type Result = { entry: PlaceIndexEntry; rank: number };

/** The places whose name or code matches a query, best match first. */
export function searchPlaces(
	index: PlaceIndex,
	query: string,
): PlaceIndexEntry[] {
	const code = query.trim().toUpperCase();
	const text = normalise(query);
	if (!text) return [];
	const results: Result[] = [];
	for (const [position, entry] of [
		...index.named,
		...index.areas,
	].entries()) {
		const [id, name, , , , lastYear] = entry;
		const named = normalise(name);
		let rank: number | undefined;
		if (id === code) rank = 0;
		else if (named === text) rank = 1;
		else if (named.startsWith(text)) rank = 2;
		else if (code.length >= 3 && id.startsWith(code)) rank = 3;
		else if (text.length >= 3 && named.includes(text)) rank = 4;
		if (rank === undefined) continue;
		// Named places and current areas before those no longer in use.
		const order =
			rank * 10 +
			(position < index.named.length ? 0 : 1) +
			(lastYear === null ? 0 : 2);
		results.push({ entry, rank: order });
	}
	return results
		.sort((a, b) => a.rank - b.rank || a.entry[1].localeCompare(b.entry[1]))
		.slice(0, 12)
		.map(({ entry }) => entry);
}
