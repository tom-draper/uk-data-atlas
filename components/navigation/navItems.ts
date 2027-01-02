import type { NavItem } from "@/components/navigation/navLinks";
import { REPOSITORY_URL } from "@/lib/site";
import { LINKED_TOPICS } from "@/lib/topics/topicLinks";

/**
 * The menu, built on the server and passed to its client components, so the
 * list of ranking pages the topics are checked against stays out of the browser.
 */
export const NAV_ITEMS: NavItem[] = [
	{ href: "/places", label: "Places" },
	{
		label: "Topics",
		groups: LINKED_TOPICS.map(({ label, topics }) => ({
			label,
			links: topics.map(({ href, label }) => ({ href, label })),
		})),
		all: { href: "/topics", label: "All topics" },
	},
	{
		label: "Tools",
		links: [
			{ href: "/places/compare", label: "Compare places" },
			{ href: "/relationships", label: "Relationships" },
			{ href: "/where-do-you-stand", label: "Where do you stand?" },
			{ href: "/fix", label: "Fix your data" },
		],
	},
	{ href: "/maps", label: "Maps" },
	{ href: "/history", label: "History" },
	{ href: "/data", label: "Data" },
	{ href: REPOSITORY_URL, label: "GitHub" },
];
