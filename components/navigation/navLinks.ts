import { REPOSITORY_URL } from "@/lib/site";

export type NavLink = { href: string; label: string };
export type NavGroup = { label: string; links: NavLink[] };
export type NavItem = NavLink | NavGroup;

export const NAV_ITEMS: NavItem[] = [
	{ href: "/places", label: "Places" },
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
