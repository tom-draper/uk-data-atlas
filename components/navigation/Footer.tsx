import Link from "next/link";
import type { NavGroup } from "@/components/navigation/navLinks";
import { REPOSITORY_URL, SITE_NAME } from "@/lib/site";

const GROUPS: NavGroup[] = [
	{
		label: "Explore",
		links: [
			{ href: "/places", label: "Places" },
			{ href: "/topics", label: "Topics" },
			{ href: "/maps", label: "Maps" },
			{ href: "/history", label: "History" },
			{ href: "/discover", label: "Discover" },
		],
	},
	{
		label: "Tools",
		links: [
			{ href: "/atlas", label: "Interactive map" },
			{ href: "/places/compare", label: "Compare places" },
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
			{ href: REPOSITORY_URL, label: "GitHub" },
		],
	},
];

const licenceClass =
	"underline decoration-slate-600 underline-offset-[3px] hover:decoration-slate-300";

export default function Footer() {
	return (
		<footer className="keep-light border-t border-white/10 bg-slate-900 text-slate-400">
			<div className="mx-auto w-full max-w-[1240px] px-6 py-12">
				<div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
					<div>
						<Link
							href="/"
							className="text-[17px] font-semibold tracking-tight text-white"
						>
							{SITE_NAME}
						</Link>
						<p className="mt-2 max-w-[320px] text-[14.5px] leading-relaxed">
							Maps, rankings and charts of official statistics,
							for places across the UK.
						</p>
					</div>
					<nav
						aria-label="Footer"
						className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-3"
					>
						{GROUPS.map(({ label, links }) => (
							<div key={label}>
								<h2 className="text-[13px] font-semibold text-white">
									{label}
								</h2>
								<ul className="mt-2 text-[14.5px]">
									{links.map(({ href, label }) => (
										<li key={href}>
											<Link
												href={href}
												className="inline-block py-1 transition-colors hover:text-white"
											>
												{label}
											</Link>
										</li>
									))}
								</ul>
							</div>
						))}
					</nav>
				</div>
				<div className="mt-10 space-y-1.5 border-t border-white/10 pt-6 text-[13px] leading-relaxed">
					<p>
						Contains public sector information licensed under the{" "}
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
						. Contains OS data © Crown copyright and database right.
						Each{" "}
						<Link href="/datasets" className={licenceClass}>
							dataset
						</Link>{" "}
						lists its own source and licence.
					</p>
					<p>
						{SITE_NAME} is independent and is not part of any
						government department.
					</p>
				</div>
			</div>
		</footer>
	);
}
