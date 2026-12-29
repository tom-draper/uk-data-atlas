// components/Navigation.tsx
import Link from "next/link";
import GlassFlag from "./GlassFlag";
import MobileNav from "./MobileNav";
import NavMenu from "./NavMenu";
import SiteSearch from "./SiteSearch";
import ThemeToggle from "./ThemeToggle";
import { NAV_ITEMS } from "./navItems";
import { isGroup, isPanel, type SectionPanel } from "./navLinks";
import { SITE_NAME } from "@/lib/site";

const linkClass =
	"rounded-md px-2.5 py-1.5 whitespace-nowrap text-[14px] text-slate-600 transition-colors hover:bg-white/50 hover:text-slate-900";

/**
 * The site's menu, as wide as the pages below it so their edges line up. The
 * homepage has the name as its title, so hides it here, and `.nav-bar` keeps the
 * bar off the land on its map. The API docs put `section` after the name, to show
 * they're a part of their own.
 */
export default function Navigation({
	showName = true,
	section,
}: {
	showName?: boolean;
	section?: {
		label: string;
		version: string;
		href: string;
		/** Its pages, for the mobile menu. */
		menu: SectionPanel;
	};
}) {
	return (
		<nav className="relative">
			<div className="nav-bar mx-auto flex w-full max-w-[1480px] items-center px-4 py-3 sm:px-10 sm:py-6 lg:relative lg:px-14">
				{showName && (
					<div className="mr-auto flex items-center gap-3 whitespace-nowrap">
						<Link
							href="/"
							className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-slate-900"
						>
							<GlassFlag className="h-[22px] w-9" />
							{SITE_NAME}
						</Link>
						{section && (
							<Link
								href={section.href}
								className="flex items-center gap-2 border-l border-slate-900/15 pl-3 text-[15px] font-medium text-slate-600 transition-colors hover:text-slate-900"
							>
								{section.label}
								<span className="hidden rounded-full border border-slate-900/[0.08] bg-white/60 px-2 font-mono text-[11px] leading-[18px] text-slate-500 sm:inline">
									{section.version}
								</span>
							</Link>
						)}
					</div>
				)}
				<div className="ml-auto hidden items-center justify-end gap-1 lg:flex">
					{NAV_ITEMS.map((item) =>
						isGroup(item) || isPanel(item) ? (
							<NavMenu
								key={item.label}
								item={item}
								buttonClass={linkClass}
							/>
						) : (
							<Link
								key={item.href}
								href={item.href}
								className={linkClass}
							>
								{item.label}
							</Link>
						),
					)}
				</div>
				<div className="ml-auto flex items-center lg:-mr-[7px] lg:ml-1">
					<SiteSearch />
					<ThemeToggle />
				</div>
				<MobileNav items={NAV_ITEMS} section={section?.menu} />
			</div>
		</nav>
	);
}
