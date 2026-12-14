export type NavLink = { href: string; label: string; external?: boolean };
export type NavGroup = { label: string; links: NavLink[] };
export type NavItem = NavLink | NavGroup;

export const NAV_ITEMS: NavItem[] = [
	{ href: "/maps", label: "Maps" },
	{ href: "/places", label: "Places" },
	{
		label: "Data",
		links: [
			{ href: "/datasets", label: "Datasets" },
			{ href: "/boundaries", label: "Boundaries" },
			{ href: "/download", label: "Get the data" },
		],
	},
	{ href: "/fix", label: "Fix your data" },
	{ href: "/docs/v1", label: "API" },
	{
		href: "https://github.com/tom-draper/uk-data-atlas",
		label: "GitHub",
		external: true,
	},
];

export const isGroup = (item: NavItem): item is NavGroup => "links" in item;
