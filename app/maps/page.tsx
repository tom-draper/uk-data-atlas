import type { Metadata } from "next";
import Link from "next/link";
import Navigation from "@/components/navigation/Navigation";
import { Card, Eyebrow, Sheet } from "@/components/docs/Page";
import {
	ATLAS_LOCATIONS,
	ATLAS_MAPS,
	type AtlasLocation,
	type AtlasMap,
	atlasLocationsFor,
	findAtlasLocation,
} from "@/lib/atlas/pages";
import { hasRankingFor } from "@/lib/atlas/rankingPages";
import { DERIVED_RANKINGS, rankedAreaNoun } from "@/lib/atlas/rankings";
import { JsonLd, mapsIndexJsonLd } from "@/lib/atlas/structuredData";
import { atlasMapSections } from "@/lib/atlas/mapSections";
import type { DatasetCountry } from "@uk-data-atlas/datasets";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
	// This segment has its own opengraph-image.
	image: null,
	subject: "Maps of the UK",
	description:
		"Interactive maps of elections, population, house prices, crime, deprivation, health and more for every UK nation, region and city.",
	path: "/maps",
});

const NATIONS = [
	{ name: "England", slug: "england", country: "GB-ENG" },
	{ name: "Scotland", slug: "scotland", country: "GB-SCT" },
	{ name: "Wales", slug: "wales", country: "GB-WLS" },
	{ name: "Northern Ireland", slug: "northern-ireland", country: "GB-NIR" },
] as const;

const linkClass = "link-underline";

const inCountry = (location: AtlasLocation, country: DatasetCountry) =>
	location.countries.length === 1 && location.countries[0] === country;

/** Every place within a nation, other than the nation itself. */
const placesIn = (country: DatasetCountry) =>
	ATLAS_LOCATIONS.filter(
		(location) =>
			location.kind !== "country" && inCountry(location, country),
	).sort((a, b) => a.name.localeCompare(b.name));

const WIDEST_FIRST = [
	"united-kingdom",
	...NATIONS.map((nation) => nation.slug),
];

/** The widest place a map covers: the UK, or else its one nation. */
function widestLocation(map: AtlasMap): AtlasLocation {
	const covered = atlasLocationsFor(map);
	return WIDEST_FIRST.map((slug) =>
		covered.find((location) => location.slug === slug),
	).find((location) => location !== undefined)!;
}

/** The widest place with a page for a ranking, which must cover all of it. */
const widestRanked = (map: AtlasMap) =>
	findAtlasLocation(
		WIDEST_FIRST.find((slug) => hasRankingFor(slug, map.slug)) ?? "",
	);

export default function MapsIndexPage() {
	return (
		<div className="min-h-screen bg-[#f3f3f1] text-slate-700">
			<JsonLd
				data={mapsIndexJsonLd(
					WIDEST_FIRST.map((slug) => findAtlasLocation(slug)).filter(
						(location) => location !== undefined,
					),
					"Maps of the UK",
				)}
			/>
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<div className="max-w-[760px]">
						<Eyebrow>Maps</Eyebrow>
						<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
							Maps of the UK
						</h1>
						<p className="mt-4 text-[17px] leading-[1.7] text-slate-600">
							{ATLAS_MAPS.length} interactive maps of official
							data, from election results to house prices, for
							every nation, region, city and local authority in
							the atlas. Choose a place to see every map of it.
						</p>
						<Link
							href="/atlas"
							className="mt-6 inline-flex items-center rounded-md bg-slate-900 px-4 py-2.5 text-[14px] font-medium text-white shadow-[0_8px_24px_rgba(15,23,42,0.18)] transition-colors hover:bg-slate-800"
						>
							Open the interactive map
						</Link>
					</div>

					<section className="mt-10">
						<h2 className="text-[24px] font-semibold tracking-tight text-slate-900">
							Places
						</h2>
						{NATIONS.map((nation) => (
							<div key={nation.name} className="mt-6">
								<h3 className="text-[16px] font-semibold text-slate-900">
									<Link
										href={`/maps/${nation.slug}`}
										className={linkClass}
									>
										{nation.name}
									</Link>
								</h3>
								<ul className="mt-3 columns-2 gap-6 text-[14px] text-slate-600 sm:columns-3 lg:columns-4 xl:columns-5">
									{placesIn(nation.country).map(
										(location) => (
											<li
												key={location.slug}
												className="break-inside-avoid py-0.5"
											>
												<Link
													href={`/maps/${location.slug}`}
													className={linkClass}
												>
													{location.name}
												</Link>
											</li>
										),
									)}
								</ul>
							</div>
						))}
					</section>

					<section className="mt-12">
						<h2 className="text-[24px] font-semibold tracking-tight text-slate-900">
							Every map
						</h2>
						<div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
							{atlasMapSections(ATLAS_MAPS).map((section) => (
								<Card key={section.title} className="p-5">
									<h3 className="text-[16px] font-semibold text-slate-900">
										{section.title}
									</h3>
									<ul className="mt-3 space-y-1 text-[14px] text-slate-600">
										{section.maps.map((map) => {
											const location =
												widestLocation(map);
											return (
												<li key={map.slug}>
													<Link
														href={`/atlas/${location.slug}/${map.slug}`}
														className={linkClass}
													>
														{map.name}
													</Link>{" "}
													<span className="text-slate-400">
														{location.name}
													</span>
													{hasRankingFor(
														location.slug,
														map.slug,
													) && (
														<>
															<span className="text-slate-400">
																{" · "}
															</span>
															<Link
																href={`/maps/${location.slug}/${map.slug}`}
																className={`text-slate-500 ${linkClass}`}
																title={`Every ${rankedAreaNoun(map)} ranked`}
															>
																ranked
															</Link>
														</>
													)}
												</li>
											);
										})}
									</ul>
								</Card>
							))}
							<Card className="p-5">
								<h3 className="text-[16px] font-semibold text-slate-900">
									More rankings
								</h3>
								<ul className="mt-3 space-y-1 text-[14px] text-slate-600">
									{DERIVED_RANKINGS.map((map) => {
										const location = widestRanked(map);
										if (!location) return null;
										return (
											<li key={map.slug}>
												<Link
													href={`/maps/${location.slug}/${map.slug}`}
													className={linkClass}
												>
													{map.name}
												</Link>{" "}
												<span className="text-slate-400">
													{location.name}
												</span>
											</li>
										);
									})}
								</ul>
							</Card>
						</div>
					</section>
				</Sheet>
			</main>
		</div>
	);
}
