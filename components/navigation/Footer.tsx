import GlassFlag from "@/components/navigation/GlassFlag";
import { IntentLink } from "@/components/navigation/IntentLink";
import type { NavGroup } from "@/components/navigation/navLinks";
import { REPOSITORY_URL, SITE_NAME } from "@/lib/site";

const GROUPS: NavGroup[] = [
	{
		label: "Explore",
		links: [
			{ href: "/places", label: "Places" },
			{ href: "/topics", label: "All topics" },
			{ href: "/history", label: "History" },
			{ href: "/discover", label: "Discover" },
		],
	},
	{
		label: "Tools",
		links: [
			{ href: "/atlas", label: "Interactive map" },
			{ href: "/maps", label: "Maps and rankings" },
			{ href: "/places/compare", label: "Compare places" },
			{ href: "/relationships", label: "Relationships" },
			{ href: "/where-do-you-stand", label: "Where do you stand?" },
			{ href: "/fix", label: "Fix your data" },
		],
	},
	{
		label: "Data",
		links: [
			{ href: "/datasets", label: "Datasets" },
			{ href: "/boundaries", label: "Boundaries" },
			{ href: "/download", label: "Download" },
			{ href: "/docs/v1", label: "API" },
		],
	},
	{
		label: "About",
		links: [
			{ href: "/about", label: "About" },
			{ href: "/about#contact", label: "Contact" },
			{ href: "/privacy", label: "Privacy" },
			{ href: REPOSITORY_URL, label: "GitHub" },
		],
	},
];

const licenceClass =
	"underline decoration-slate-400/60 underline-offset-[3px] transition-colors hover:text-slate-900 hover:decoration-slate-700";

/** The map that opens the homepage, fading in under a sheet of frosted glass. */
export default function Footer() {
	return (
		<footer className="relative pt-16 text-slate-600 sm:pt-28">
			<div className="footer-map" aria-hidden="true" />
			<div className="relative border-t border-white/80 bg-white/55 backdrop-blur-md dark:border-slate-900/10">
				<div className="mx-auto w-full max-w-[1240px] px-6 py-10 sm:py-12">
					<div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]">
						<div>
							<IntentLink
								href="/"
								className="inline-flex items-center gap-3 text-[17px] font-semibold tracking-tight text-slate-900"
							>
								<GlassFlag className="h-8 w-[52px]" />
								{SITE_NAME}
							</IntentLink>
							<p className="mt-3 max-w-[320px] text-[14.5px] leading-relaxed">
								Maps, rankings and charts of official
								statistics, for places across the UK.
							</p>
						</div>
						<nav
							aria-label="Footer"
							className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-4"
						>
							{GROUPS.map(({ label, links }) => (
								<div key={label}>
									<h2 className="text-[13px] font-semibold text-slate-900">
										{label}
									</h2>
									<ul className="mt-2 -ml-2.5 text-[14.5px]">
										{links.map(({ href, label }) => (
											<li key={href}>
												<IntentLink
													href={href}
													className="inline-block rounded-md px-2.5 py-1 transition-colors hover:bg-white/85 hover:text-slate-900"
												>
													{label}
												</IntentLink>
											</li>
										))}
									</ul>
								</div>
							))}
						</nav>
					</div>
					<div className="mt-10 space-y-1.5 border-t border-white/80 pt-6 dark:border-slate-900/10 text-[13px] leading-relaxed">
						<p>
							Contains public sector information licensed under
							the{" "}
							<a
								href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"
								className={licenceClass}
							>
								Open Government Licence v3.0
							</a>{" "}
							and Parliamentary information licensed under the{" "}
							<a
								href="https://www.parliament.uk/site-information/copyright/open-parliament-licence/"
								className={licenceClass}
							>
								Open Parliament Licence v3.0
							</a>
							. Contains OS data © Crown copyright and database
							right. Each{" "}
							<IntentLink
								href="/datasets"
								className={licenceClass}
							>
								dataset
							</IntentLink>{" "}
							lists its own source and licence.
						</p>
						<p>
							{SITE_NAME} is independent and is not part of any
							government department.
						</p>
					</div>
				</div>
			</div>
		</footer>
	);
}
