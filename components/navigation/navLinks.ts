export type NavLink = { href: string; label: string };
export type NavGroup = { label: string; links: NavLink[] };
/** Several groups of links, shown together, and the page that lists them. */
export type NavPanel = { label: string; groups: NavGroup[]; all: NavLink };
/** A section's own pages, which may have no page that lists them all. */
export type SectionPanel = Omit<NavPanel, "all"> & { all?: NavLink };
export type NavItem = NavLink | NavGroup | NavPanel;

export const isGroup = (item: NavItem): item is NavGroup => "links" in item;
export const isPanel = (item: NavItem): item is NavPanel => "groups" in item;
