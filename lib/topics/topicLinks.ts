import { hasRankingFor } from "@/lib/atlas/rankingPages";
import { WIDEST_FIRST } from "@/lib/atlas/widest";
import { IN_DEPTH_SLUGS, topicPath, TOPICS_BY_GROUP } from "./topicList";

/** The widest place with a ranked map of a measure. */
export const measurePlace = (page: string) =>
	WIDEST_FIRST.find((slug) => hasRankingFor(slug, page));

function measureHref(page: string) {
	if (IN_DEPTH_SLUGS.some((slug) => slug === page)) return topicPath(page);
	if (page.startsWith("history#")) return `/${page}`;
	const place = measurePlace(page);
	if (!place) throw new Error(`No page for the measure ${page}`);
	return `/maps/${place}/${page}`;
}

/** Every topic by group, each with the address of its page and its measures. */
export const LINKED_TOPICS = TOPICS_BY_GROUP.map(({ topics, ...group }) => ({
	...group,
	topics: topics.map((topic) => {
		const measures = topic.measures.map((measure) => ({
			...measure,
			href: measureHref(measure.page),
		}));
		return {
			...topic,
			measures,
			href: topic.slug ? topicPath(topic.slug) : measures[0]!.href,
		};
	}),
}));

export type LinkedMeasure =
	(typeof LINKED_TOPICS)[number]["topics"][number]["measures"][number];
