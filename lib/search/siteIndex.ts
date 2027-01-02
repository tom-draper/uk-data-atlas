import { ATLAS_MAPS } from "@/lib/atlas/pages";
import { DERIVED_RANKINGS } from "@/lib/atlas/rankings";
import { widestLocation, widestRanked } from "@/lib/atlas/widest";
import { loadCatalogue } from "@/lib/docs/catalogue";
import { FINDINGS, findingPath } from "@/lib/discover/findings";
import { HISTORY } from "@/lib/history/charts";
import {
	boundaryEntries,
	boundaryHref,
	datasetEntries,
	datasetHref,
} from "@/lib/reference/entries";
import type { SiteEntry } from "@/lib/search/siteSearch";
import { LINKED_TOPICS } from "@/lib/topics/topicLinks";
import { topicPath } from "@/lib/topics/topicList";
import { TOPIC_PAGES } from "@/lib/topics/topicPages";

const PAGES: SiteEntry[] = [
	{
		type: "Page",
		label: "Places",
		detail: "Every council, constituency, town, ward and postcode",
		href: "/places",
	},
	{
		type: "Page",
		label: "All topics",
		detail: "Topic pages and what each covers",
		href: "/topics",
	},
	{
		type: "Page",
		label: "Maps and rankings",
		detail: "Every subject mapped and ranked",
		href: "/maps",
	},
	{
		type: "Page",
		label: "Interactive map",
		detail: "Explore every dataset on one map",
		href: "/atlas",
	},
	{
		type: "Page",
		label: "Compare places",
		detail: "Two places side by side",
		href: "/places/compare",
	},
	{
		type: "Page",
		label: "Relationships",
		detail: "Plot two measures against each other",
		href: "/relationships",
		keywords: "scatter plot correlation compare measures chart tool",
	},
	{
		type: "Page",
		label: "Where do you stand?",
		detail: "How your pay and wealth compare",
		href: "/where-do-you-stand",
		keywords:
			"salary percentile calculator income wealth pay by age top 10% good salary tool",
	},
	{
		type: "Page",
		label: "Fix your data",
		detail: "Match names and codes, and move figures between boundaries",
		href: "/fix",
		keywords: "convert csv spreadsheet upload tool",
	},
	{
		type: "Page",
		label: "History",
		detail: "National figures over the decades",
		href: "/history",
	},
	{
		type: "Page",
		label: "Discover",
		detail: "Findings from the latest figures",
		href: "/discover",
	},
	{
		type: "Page",
		label: "Data",
		detail: "Every way to get the data",
		href: "/data",
	},
	{
		type: "Page",
		label: "Datasets",
		detail: "Sources, years and licences",
		href: "/datasets",
	},
	{
		type: "Page",
		label: "Boundaries",
		detail: "Every kind of area and its releases",
		href: "/boundaries",
	},
	{
		type: "Page",
		label: "Download",
		detail: "The atlas as a database",
		href: "/download",
		keywords: "sqlite postgres",
	},
	{
		type: "Page",
		label: "API",
		detail: "Use the data in your own code",
		href: "/docs/v1",
		keywords: "developer documentation docs",
	},
];

/** Every page of the site but its places, which have an index of their own. */
export async function siteIndex(): Promise<SiteEntry[]> {
	const catalogue = await loadCatalogue();
	// The plain names the topics page gives a page also find it by search.
	const measures = new Map(
		LINKED_TOPICS.flatMap(({ topics }) =>
			topics.flatMap(({ label: topic, measures }) =>
				measures.map(
					({ label, about, href }) =>
						[
							href,
							{ about, keywords: `${label} ${topic}` },
						] as const,
				),
			),
		),
	);
	const described = (entry: SiteEntry): SiteEntry => {
		const measure = measures.get(entry.href);
		return measure
			? { ...entry, detail: measure.about, keywords: measure.keywords }
			: entry;
	};
	const entries: SiteEntry[] = [
		...TOPIC_PAGES.map(({ slug, label, about, group, measures }) => ({
			type: "Topic" as const,
			label,
			detail: about,
			href: topicPath(slug),
			keywords: [group, ...measures.map(({ label }) => label)].join(" "),
		})),
		...[...new Set([...ATLAS_MAPS, ...DERIVED_RANKINGS])].map((map) => {
			const ranked = widestRanked(map);
			const place = ranked ?? widestLocation(map);
			return described({
				type: "Map",
				label: map.name,
				detail: place.name,
				href: `/${ranked ? "maps" : "atlas"}/${place.slug}/${map.slug}`,
			});
		}),
		...HISTORY.flatMap(({ title, charts }) =>
			charts.map(({ id, chart }): SiteEntry => ({
				type: "History",
				label: chart.title,
				detail: title,
				href: `/history#${id}`,
			})),
		),
		...FINDINGS.map((finding): SiteEntry => ({
			type: "Finding",
			label: finding.title,
			detail: finding.topic,
			href: findingPath(finding),
		})),
		...PAGES,
		...datasetEntries(catalogue).map((dataset): SiteEntry => ({
			type: "Dataset",
			label: dataset.title,
			href: datasetHref(dataset.slug),
		})),
		...boundaryEntries(catalogue)
			.filter(({ releases }) => releases > 0)
			.map((boundary): SiteEntry => ({
				type: "Boundary",
				label: boundary.title,
				href: boundaryHref(boundary.id),
			})),
	];
	return [...new Map(entries.map((entry) => [entry.href, entry])).values()];
}
