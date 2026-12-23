export type NavLink = {
	href: string;
	label: string;
	external?: boolean;
	/** Drawn as a filled button. */ primary?: boolean;
};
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
		],
	},
	{ href: "/fix", label: "Fix your data" },
	{ href: "/docs/v1", label: "API" },
	{ href: "/download", label: "Download", primary: true },
	{
		href: "https://github.com/tom-draper/uk-data-atlas",
		label: "GitHub",
		external: true,
	},
];

export const isGroup = (item: NavItem): item is NavGroup => "links" in item;
