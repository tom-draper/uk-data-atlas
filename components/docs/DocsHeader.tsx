"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { glassPane } from "@/lib/docs/theme";
import SiteSearch from "../navigation/SiteSearch";
import ThemeToggle from "../navigation/ThemeToggle";
import GlassOverlays from "../panels/GlassOverlays";

export default function DocsHeader() {
	const pathname = usePathname();

	return (
		<header className="sticky top-0 z-30 px-3 pt-4 sm:px-4">
			<div
				className="relative mx-auto max-w-[calc(1480px-1.5rem)] overflow-hidden rounded-md sm:max-w-[calc(1480px-2rem)] shadow-none!"
				style={glassPane}
			>
				<GlassOverlays isDark={false} />
				<div className="relative z-10 flex h-9 items-center gap-3 px-3 sm:pr-4 sm:pl-0">
					<Link href="/" className="-mr-3 hidden shrink-0 sm:block">
						<Image
							src="/union-jack.png"
							alt=""
							width={72}
							height={36}
							className="-m-px mr-3 h-9 rounded-r-md opacity-60 scale-x-[-1] dark:opacity-15"
							style={{
								filter: "contrast(0.2) grayscale(1) brightness(1.8)",
							}}
						/>
					</Link>
					<Link href="/" className="flex shrink-0 items-center">
						<span className="text-[15px] font-semibold tracking-tight text-slate-900">
							UK Data Atlas
						</span>
					</Link>
					<span className="h-4 w-px bg-slate-900/10" aria-hidden />
					<Link
						href="/docs/v1"
						className="text-[14px] leading-5 font-medium text-slate-600 hover:text-slate-900"
					>
						API
					</Link>
					<span className="hidden h-5 items-center rounded-full border border-slate-900/[0.08] bg-white/60 px-2 font-mono text-[11px] leading-5 text-slate-500 sm:inline-flex">
						v1
					</span>

					<nav className="ml-auto flex items-center gap-1 text-[13px]">
						<HeaderLink
							href="/docs/v1/concepts/measures"
							active={pathname.startsWith("/docs/v1/concepts")}
							className="hidden lg:block"
						>
							Concepts
						</HeaderLink>
						<HeaderLink
							href="/docs/v1/responses"
							active={[
								"/docs/v1/responses",
								"/docs/v1/pagination",
								"/docs/v1/formats",
								"/docs/v1/caching",
								"/docs/v1/rate-limits",
								"/docs/v1/errors",
							].some((prefix) => pathname.startsWith(prefix))}
							className="hidden lg:block"
						>
							Using the API
						</HeaderLink>
						<HeaderLink
							href="/docs/v1/guides/map"
							active={pathname.startsWith("/docs/v1/guides")}
							className="hidden lg:block"
						>
							Guides
						</HeaderLink>
						<HeaderLink
							href="/docs/v1/datasets"
							active={pathname.startsWith("/docs/v1/datasets")}
							className="hidden lg:block"
						>
							Datasets
						</HeaderLink>
						<HeaderLink
							href="/docs/v1/boundaries"
							active={pathname.startsWith("/docs/v1/boundaries")}
							className="hidden lg:block"
						>
							Boundaries
						</HeaderLink>
						<HeaderLink
							href="/docs/v1/reference"
							active={pathname.startsWith("/docs/v1/reference")}
							className="hidden lg:block"
						>
							API reference
						</HeaderLink>
						<HeaderLink
							href="/docs/v1/downloads"
							active={pathname.startsWith("/docs/v1/downloads")}
							className="hidden lg:block"
						>
							Downloads
						</HeaderLink>
						<div className="flex">
							<SiteSearch />
							<ThemeToggle />
						</div>
					</nav>
				</div>
			</div>
		</header>
	);
}

function HeaderLink({
	href,
	active = false,
	className = "",
	children,
}: {
	href: string;
	active?: boolean;
	className?: string;
	children: React.ReactNode;
}) {
	return (
		<Link
			href={href}
			className={`px-2.5 py-1.5 transition-colors ${
				active
					? "font-medium text-slate-900"
					: "text-slate-600 hover:text-slate-900"
			} ${className}`}
		>
			{children}
		</Link>
	);
}
