import { normalise } from "@/lib/places/search";

/** What a page is, in the order that settles equally good matches. */
export const SITE_ENTRY_TYPES = [
	"Topic",
	"Map",
	"History",
	"Finding",
	"Page",
	"Dataset",
	"Boundary",
] as const;

export type SiteEntryType = (typeof SITE_ENTRY_TYPES)[number];

/** A page of the site, and the other words that should find it. */
export type SiteEntry = {
	type: SiteEntryType;
	label: string;
	detail?: string;
	href: string;
	keywords?: string;
};

const LIMIT = 8;

/** Whether every word of a query starts a word of the text. */
const hasWords = (text: string, words: string[]) =>
	words.every((word) => ` ${text}`.includes(` ${word}`));

function rankOf(entry: SiteEntry, text: string, words: string[]) {
	const label = normalise(entry.label);
	if (label === text) return 0;
	// A topic covers more than one thing, so its first words name it too.
	if (` ${label} `.startsWith(` ${text} `) && entry.type === "Topic")
		return 0;
	if (label.startsWith(text)) return 1;
	if (hasWords(label, words)) return 2;
	// A chart's detail is the group it sits in, which would find its neighbours.
	const detail = entry.type === "History" ? "" : (entry.detail ?? "");
	const all = `${label} ${normalise(`${detail} ${entry.keywords ?? ""}`)}`;
	return hasWords(all, words) ? 3 : undefined;
}

/** The site's own pages that match a query, best match first. */
export function searchSite(
	entries: readonly SiteEntry[],
	query: string,
): SiteEntry[] {
	const text = normalise(query);
	if (!text) return [];
	const words = text.split(" ");
	return entries
		.flatMap((entry) => {
			const rank = rankOf(entry, text, words);
			return rank === undefined ? [] : [{ entry, rank }];
		})
		.sort(
			(a, b) =>
				a.rank - b.rank ||
				SITE_ENTRY_TYPES.indexOf(a.entry.type) -
					SITE_ENTRY_TYPES.indexOf(b.entry.type) ||
				a.entry.label.localeCompare(b.entry.label),
		)
		.slice(0, LIMIT)
		.map(({ entry }) => entry);
}

/**
 * Whether a query is a page's own name, or the start of it. Those pages are
 * listed above any place that matches.
 */
export const namesPage = (entry: SiteEntry | undefined, query: string) =>
	entry !== undefined && normalise(entry.label).startsWith(normalise(query));
