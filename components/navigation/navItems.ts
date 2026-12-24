import type { NavItem } from "@/components/navigation/navLinks";
import { REPOSITORY_URL } from "@/lib/site";
import { SUBJECT_GROUPS } from "@/lib/topics/subjects";

/**
 * The menu, built on the server and passed to its client components, so the
 * list of ranking pages the topics are checked against stays out of the browser.
 */
export const NAV_ITEMS: NavItem[] = [
	{ href: "/places", label: "Places" },
	{
		label: "Topics",
		groups: SUBJECT_GROUPS.map(({ label, subjects }) => ({
			label,
			links: subjects.map(({ href, label }) => ({ href, label })),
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
	{ href: "/data", label: "Data" },
	{ href: REPOSITORY_URL, label: "GitHub" },
];
