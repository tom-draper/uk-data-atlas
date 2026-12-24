import { type HistoryChart, historyChart } from "@/lib/history/charts";
import { IN_DEPTH_SLUGS, topicPath } from "./topicList";
import { LINKED_TOPICS, type LinkedMeasure } from "./topicLinks";
import { type Topic, TOPICS } from "./topics";

export type TopicPage = {
	slug: string;
	label: string;
	about: string;
	group: string;
	title: string;
	description: string;
	/** The topic a page about one of its measures belongs to. */
	parent?: { label: string; href: string };
	charts: readonly HistoryChart[];
	inDepth?: Topic;
	/** The measures its charts and rankings do not already show. */
	measures: readonly LinkedMeasure[];
};

const inDepthTopic = (slug: string): Topic | undefined => {
	const found = IN_DEPTH_SLUGS.find((inDepth) => inDepth === slug);
	return found && TOPICS[found];
};

const listed = new Intl.ListFormat("en-GB");

/** Every page under /topics: the topics, then the measures with their own. */
export const TOPIC_PAGES: readonly TopicPage[] = LINKED_TOPICS.flatMap(
	({ label: group, topics }) =>
		topics.flatMap((topic): TopicPage[] => {
			const { slug, label, about, measures } = topic;
			if (!slug) return [];
			const inDepth = inDepthTopic(slug);
			const ranked = new Set(inDepth?.rankings.map(({ map }) => map));
			return [
				{
					slug,
					label,
					about,
					group,
					title: inDepth?.title ?? `${label} in the UK`,
					description:
						inDepth?.description ??
						`${listed.format(measures.map(({ label }) => label))}: the latest official figures, and the areas with the highest and lowest.`,
					charts: inDepth
						? [inDepth.chart]
						: (topic.charts ?? []).map(historyChart),
					inDepth,
					measures: measures.filter(
						({ href, page }) =>
							href !== topic.href &&
							!href.startsWith("/history") &&
							!ranked.has(page),
					),
				},
				...measures.flatMap((measure): TopicPage[] => {
					const own = inDepthTopic(measure.page);
					if (!own || measure.page === slug) return [];
					return [
						{
							slug: measure.page,
							label: measure.label,
							about: measure.about,
							group,
							title: own.title,
							description: own.description,
							parent: { label, href: topicPath(slug) },
							charts: [own.chart],
							inDepth: own,
							measures: [],
						},
					];
				}),
			];
		}),
);

export const findTopicPage = (slug: string) =>
	TOPIC_PAGES.find((page) => page.slug === slug);
