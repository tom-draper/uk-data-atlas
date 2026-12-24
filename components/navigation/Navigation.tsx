// components/Navigation.tsx
import Link from "next/link";
import GlassFlag from "./GlassFlag";
import MobileNav from "./MobileNav";
import NavMenu from "./NavMenu";
import SiteSearch from "./SiteSearch";
import ThemeToggle from "./ThemeToggle";
import { NAV_ITEMS } from "./navItems";
import { isGroup, isPanel } from "./navLinks";
import { SITE_NAME } from "@/lib/site";

const linkClass =
	"rounded-md px-2.5 py-1.5 whitespace-nowrap text-[14px] text-slate-600 transition-colors hover:bg-white/50 hover:text-slate-900";

/**
 * The site's menu, as wide as the pages below it so their edges line up. The
 * homepage has the name as its title, so hides it here, and `.nav-bar` keeps the
 * bar off the land on its map.
 */
export default function Navigation({
	showName = true,
}: {
	showName?: boolean;
}) {
	return (
		<nav className="relative">
			<div className="nav-bar mx-auto flex w-full max-w-[1480px] items-center px-4 py-3 sm:px-10 sm:py-6 lg:relative lg:px-14">
				{showName && (
					<Link
						href="/"
						className="mr-auto flex items-center gap-2.5 text-[15px] font-semibold tracking-tight whitespace-nowrap text-slate-900"
					>
						<GlassFlag className="h-[22px] w-9" />
						{SITE_NAME}
					</Link>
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
				<MobileNav items={NAV_ITEMS} />
			</div>
		</nav>
	);
}
