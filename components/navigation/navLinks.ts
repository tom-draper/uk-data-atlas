import { REPOSITORY_URL } from "@/lib/site";
import { TOPIC_GROUPS, topicPath } from "@/lib/topics/topicList";

export type NavLink = { href: string; label: string };
export type NavGroup = { label: string; links: NavLink[] };
/** Several groups of links, shown together, and the page that lists them. */
export type NavPanel = { label: string; groups: NavGroup[]; all: NavLink };
export type NavItem = NavLink | NavGroup | NavPanel;

export const NAV_ITEMS: NavItem[] = [
	{ href: "/places", label: "Places" },
	{
		label: "Topics",
		groups: TOPIC_GROUPS.map(({ label, topics }) => ({
			label,
			links: topics.map(({ slug, label }) => ({
				href: topicPath(slug),
				label,
			})),
		})),
		all: { href: "/topics", label: "All topics" },
	},
	{
		label: "Tools",
		links: [
			{ href: "/places/compare", label: "Compare places" },
			{ href: "/fix", label: "Fix your data" },
		],
	},
	{ href: "/maps", label: "Maps" },
	{ href: "/history", label: "History" },
	{ href: "/discover", label: "Discover" },
	{ href: "/data", label: "Data" },
	{ href: REPOSITORY_URL, label: "GitHub" },
];

export const isGroup = (item: NavItem): item is NavGroup => "links" in item;
export const isPanel = (item: NavItem): item is NavPanel => "groups" in item;
