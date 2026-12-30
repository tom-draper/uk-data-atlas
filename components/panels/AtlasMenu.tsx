"use client";
import Link from "next/link";
import { Menu } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { usePlaceMapsHref } from "@/lib/context/AtlasPlaceContext";
import { useIsDark } from "@/lib/context/ThemeContext";
import { useDismiss } from "@/lib/ui/useDismiss";
import packageJson from "../../package.json";
import { menuClass } from "./GlassBox";

/** The rest of the site, from the atlas. */
export function AtlasMenu() {
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);
	const close = useCallback(() => setOpen(false), []);
	useDismiss(open, ref, close);
	const isDark = useIsDark();
	const mapsHref = usePlaceMapsHref();
	const item = `block rounded-md px-2.5 py-1.5 ${isDark ? "hover:bg-white/10" : "hover:bg-slate-100"}`;

	return (
		<div ref={ref} className="relative">
			<button
				type="button"
				aria-label="Menu"
				aria-expanded={open}
				onClick={() => setOpen(!open)}
				className={`grid size-9 cursor-pointer place-items-center rounded-lg transition-colors ${isDark ? "text-gray-300 hover:bg-white/10" : "text-slate-600 hover:bg-slate-900/6"}`}
			>
				<Menu className="size-4.5" strokeWidth={1.8} />
			</button>
			{open && (
				<nav
					aria-label="Site"
					className={`absolute top-full right-0 z-30 mt-1 w-48 p-1 ${menuClass(isDark)}`}
				>
					<Link className={item} href="/">
						Home
					</Link>
					<Link className={item} href={mapsHref ?? "/maps"}>
						All maps
					</Link>
					<Link className={item} href="/places">
						Places
					</Link>
					<Link className={item} href="/datasets">
						Data and sources
					</Link>
					<a
						className={item}
						href="https://github.com/tom-draper/uk-data-atlas"
						target="_blank"
						rel="noopener noreferrer"
					>
						GitHub
						<span
							className={`float-right ${isDark ? "text-gray-500" : "text-gray-400"}`}
						>
							v{packageJson.version}
						</span>
					</a>
				</nav>
			)}
		</div>
	);
}
