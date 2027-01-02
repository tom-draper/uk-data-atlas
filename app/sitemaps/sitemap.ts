import type { MetadataRoute } from "next";
import { readingOrder } from "@/lib/docs/navigation";
import { loadApiContract } from "@/lib/docs/openapi";
import {
	ATLAS_LOCATIONS,
	atlasMapsFor,
	isIndexedLocation,
} from "@/lib/atlas/pages";
import { isIndexedRanking, RANKING_PAGES } from "@/lib/atlas/rankingPages";
import { FINDINGS, findingPath } from "@/lib/discover/findings";
import { loadPlaceIndex } from "@/lib/places/load";
import { topicPath } from "@/lib/topics/topicList";
import { TOPIC_PAGES } from "@/lib/topics/topicPages";
import { SITE_URL } from "@/lib/site";
import dataRelease from "../../data-release.json";

/**
 * When the data behind the maps and places pages last changed: the date in
 * the data release's tag.
 */
const DATA_UPDATED = /\d{4}-\d{2}-\d{2}/.exec(dataRelease.tag)?.[0];
const dataUpdated = DATA_UPDATED ? { lastModified: DATA_UPDATED } : {};

/** Every page of the API docs. */
function docsEntries(): MetadataRoute.Sitemap {
	return readingOrder(loadApiContract()).map((link) => ({
		url: `${SITE_URL}${link.href}`,
		changeFrequency: "monthly" as const,
		// Endpoint pages are many and narrow; the written pages lead.
		priority: link.method ? 0.5 : 0.7,
	}));
}

/**
 * The browse pages, each map's page where its data reaches, and the ranking
 * pages long enough to be indexed.
 */
function mapEntries(): MetadataRoute.Sitemap {
	const locations = ATLAS_LOCATIONS.filter(isIndexedLocation);
	const slugs = new Set(locations.map(({ slug }) => slug));
	return [
		{
			url: `${SITE_URL}/maps`,
			...dataUpdated,
			changeFrequency: "monthly" as const,
			priority: 0.8,
		},
		...locations.flatMap((location) => [
			{
				url: `${SITE_URL}/maps/${location.slug}`,
				...dataUpdated,
				changeFrequency: "monthly" as const,
				priority: 0.7,
			},
			...atlasMapsFor(location).map((map) => ({
				url: `${SITE_URL}/atlas/${location.slug}/${map.slug}`,
				...dataUpdated,
				changeFrequency: "monthly" as const,
				priority: 0.6,
			})),
		]),
		...RANKING_PAGES.filter(
			({ location, areas }) =>
				slugs.has(location) && isIndexedRanking(areas),
		).map(({ location, map }) => ({
			url: `${SITE_URL}/maps/${location}/${map}`,
			...dataUpdated,
			changeFrequency: "monthly" as const,
			priority: 0.6,
		})),
	];
}

/**
 * The sitemaps, each within Google's 50,000 URL limit: the site's own pages
 * with its councils, constituencies, towns, police force areas and named places,
 * then the many wards in one of their own. Parishes, built-up areas and areas
 * no longer in use are left out: they are about 30,000 narrow pages, and they
 * are noindex.
 */
export const SITEMAPS = ["site", "wards"] as const;

type SitemapId = (typeof SITEMAPS)[number];

/** Which sitemap an area's page is in, or null for none. */
const sitemapOf = (kind: string, lastYear: number | null): SitemapId | null =>
	lastYear !== null || kind === "parish" || kind === "builtUpArea"
		? null
		: kind === "ward"
			? "wards"
			: "site";

/** The places in one sitemap, and the places index in the site's own. */
async function placeEntries(id: SitemapId): Promise<MetadataRoute.Sitemap> {
	const PLACE_INDEX = await loadPlaceIndex();
	return [
		...(id === "site"
			? [
					{
						url: `${SITE_URL}/places`,
						...dataUpdated,
						changeFrequency: "monthly" as const,
						priority: 0.8,
					},
				]
			: []),
		...[...PLACE_INDEX.named, ...PLACE_INDEX.areas]
			.filter(
				([, , kind, , , lastYear]) => sitemapOf(kind, lastYear) === id,
			)
			.map(([place]) => ({
				url: `${SITE_URL}/places/${place}`,
				...dataUpdated,
				changeFrequency: "monthly" as const,
				// Councils and named places lead; wards are many and narrow.
				priority: id === "site" ? 0.6 : 0.4,
			})),
	];
}

export async function generateSitemaps() {
	return SITEMAPS.map((id) => ({ id }));
}

export default async function sitemap(props: {
	id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
	const id = (await props.id) as SitemapId;
	if (id !== "site") return placeEntries(id);
	return [
		{
			url: SITE_URL,
			changeFrequency: "monthly",
			priority: 1,
		},
		{
			url: `${SITE_URL}/atlas`,
			changeFrequency: "monthly",
			priority: 0.9,
		},
		{
			url: `${SITE_URL}/fix`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${SITE_URL}/places/compare`,
			changeFrequency: "monthly",
			priority: 0.7,
		},
		{
			url: `${SITE_URL}/relationships`,
			changeFrequency: "monthly",
			priority: 0.7,
		},
		{
			url: `${SITE_URL}/where-do-you-stand`,
			changeFrequency: "monthly",
			priority: 0.7,
		},
		...["/topics", ...TOPIC_PAGES.map(({ slug }) => topicPath(slug))].map(
			(path) => ({
				url: `${SITE_URL}${path}`,
				changeFrequency: "monthly" as const,
				priority: 0.8,
			}),
		),
		{
			url: `${SITE_URL}/history`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${SITE_URL}/discover`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		...FINDINGS.map((finding) => ({
			url: `${SITE_URL}${findingPath(finding)}`,
			lastModified: finding.published,
			priority: 0.8,
		})),
		{
			url: `${SITE_URL}/data`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${SITE_URL}/download`,
			changeFrequency: "monthly",
			priority: 0.8,
		},
		{
			url: `${SITE_URL}/datasets`,
			changeFrequency: "monthly",
			priority: 0.6,
		},
		{
			url: `${SITE_URL}/boundaries`,
			changeFrequency: "monthly",
			priority: 0.6,
		},
		{
			url: `${SITE_URL}/about`,
			changeFrequency: "yearly",
			priority: 0.3,
		},
		{
			url: `${SITE_URL}/privacy`,
			changeFrequency: "yearly",
			priority: 0.1,
		},
		...mapEntries(),
		...(await placeEntries("site")),
		...docsEntries(),
	];
}
