// components/Navigation.tsx
import Link from "next/link";
import MobileNav from "./MobileNav";
import NavMenu from "./NavMenu";
import { isGroup, NAV_ITEMS } from "./navLinks";

const linkClass =
	"rounded-md px-2.5 py-1.5 whitespace-nowrap text-[14px] text-slate-600 transition-colors hover:bg-white/50 hover:text-slate-900";

const primaryClass =
	"mx-1.5 rounded-md bg-slate-900 px-3 py-1.5 whitespace-nowrap text-[14px] font-medium text-white transition-colors hover:bg-slate-800";

export default function Navigation() {
	return (
		<nav className="relative">
			<div className="mx-auto w-full px-4 py-3 sm:w-[90%] sm:py-6 min-[1301px]:w-[65%]">
				<MobileNav items={NAV_ITEMS} />
				<div className="hidden items-center justify-end gap-1 sm:flex">
					{NAV_ITEMS.map((item) =>
						isGroup(item) ? (
							<NavMenu
								key={item.label}
								label={item.label}
								buttonClass={linkClass}
								links={item.links}
							/>
						) : item.external ? (
							<a
								key={item.href}
								href={item.href}
								target="_blank"
								rel="noopener noreferrer"
								className={linkClass}
							>
								{item.label}
							</a>
						) : (
							<Link
								key={item.href}
								href={item.href}
								className={
									item.primary ? primaryClass : linkClass
								}
							>
								{item.label}
							</Link>
						),
					)}
				</div>
			</div>
		</nav>
	);
}
