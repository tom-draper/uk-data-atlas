/** The topics with a page, in the groups and words the menu shows them in. */
export const TOPIC_GROUPS = [
	{
		label: "Housing",
		topics: [{ slug: "house-prices", label: "House prices" }],
	},
	{ label: "Society", topics: [{ slug: "crime", label: "Crime" }] },
] as const;

export type TopicSlug = (typeof TOPIC_GROUPS)[number]["topics"][number]["slug"];

export const topicPath = (slug: TopicSlug) => `/topics/${slug}`;

export const TOPIC_SLUGS: readonly TopicSlug[] = TOPIC_GROUPS.flatMap(
	({ topics }) => topics.map(({ slug }) => slug),
);
