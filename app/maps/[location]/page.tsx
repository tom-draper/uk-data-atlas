import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Navigation from "@/components/navigation/Navigation";
import { Breadcrumbs, Card, Sheet } from "@/components/docs/Page";
import {
	ATLAS_LOCATIONS,
	type AtlasLocation,
	atlasMapsFor,
	atlasMapTitle,
	findAtlasLocation,
	locationLabel,
} from "@/lib/atlas/pages";
import { mapCardSentence, rankingExtremes } from "@/lib/atlas/mapCards";
import { atlasMapSections } from "@/lib/atlas/mapSections";
import type { RankingRow } from "@/lib/atlas/rankingRows";
import { rankedAreaNoun, rankedValueLabel } from "@/lib/atlas/rankings";
import { JsonLd, locationMapsJsonLd } from "@/lib/atlas/structuredData";
import { pageMetadata } from "@/lib/site";

type Params = Promise<{ location: string }>;

export const dynamicParams = false;

export function generateStaticParams() {
	return ATLAS_LOCATIONS.map((location) => ({ location: location.slug }));
}

async function resolveLocation(params: Params) {
	const location = findAtlasLocation((await params).location);
	if (!location) notFound();
	return location;
}

function placeName(location: AtlasLocation) {
	return location.name === "United Kingdom"
		? "the UK"
		: locationLabel(location);
}

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const location = await resolveLocation(params);
	return pageMetadata({
		// This segment has its own opengraph-image.
		image: null,
		subject: `Maps of ${placeName(location)}`,
		description: `Interactive maps of ${placeName(location)}: election results, population, house prices, crime, deprivation, health and more, from official sources.`,
		path: `/maps/${location.slug}`,
	});
}

const linkClass =
	"underline decoration-slate-300 underline-offset-[3px] hover:decoration-slate-700";

function Extreme({ label, row }: { label: string; row: RankingRow }) {
	return (
		<div className="flex items-baseline gap-3">
			<dt className="w-16 shrink-0 text-slate-500">{label}</dt>
			<dd className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
				<span className="min-w-0 break-words text-slate-900">
					{row.href ? (
						<Link href={row.href} className={linkClass}>
							{row.name}
						</Link>
					) : (
						row.name
					)}
					{row.note && (
						<span className="text-slate-500">, {row.note}</span>
					)}
				</span>
				<span className="shrink-0 tabular-nums text-slate-900">
					{row.value}
				</span>
			</dd>
		</div>
	);
}

export default async function LocationMapsPage({ params }: { params: Params }) {
	const location = await resolveLocation(params);
	const maps = atlasMapsFor(location);
	const extremes = new Map(
		await Promise.all(
			maps.map(
				async (map) =>
					[map.slug, await rankingExtremes(location, map)] as const,
			),
		),
	);
	// The curated places in the same nations; /maps lists every council.
	const neighbours = ATLAS_LOCATIONS.filter(
		(other) =>
			other.slug !== location.slug &&
			other.kind !== "local-authority" &&
			other.countries.some((country) =>
				location.countries.includes(country),
			),
	);

	return (
		<div className="min-h-screen bg-[#f3f3f1] text-slate-700">
			<JsonLd
				data={locationMapsJsonLd(
					location,
					maps,
					`Maps of ${placeName(location)}`,
				)}
			/>
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<Breadcrumbs
						trail={[
							{ label: "Maps", href: "/maps" },
							{ label: location.name },
						]}
					/>
					<div className="max-w-[760px]">
						<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
							Maps of {placeName(location)}
						</h1>
						<p className="mt-4 text-[17px] leading-[1.7] text-slate-600">
							{maps.length} interactive maps of{" "}
							{placeName(location)}, from official sources. Each
							opens in the atlas, coloured area by area, with
							charts summarising {placeName(location)} as a whole.
						</p>
					</div>

					{atlasMapSections(maps).map((section) => (
						<section key={section.title} className="mt-10">
							<h2 className="text-[22px] font-semibold tracking-tight text-slate-900">
								{section.title}
							</h2>
							<div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
								{section.maps.map((map) => (
									<Card key={map.slug} className="p-5">
										<h3 className="text-[16px] font-semibold text-slate-900">
											<Link
												href={`/atlas/${location.slug}/${map.slug}`}
												className={linkClass}
											>
												{atlasMapTitle(map)} in{" "}
												{placeName(location)}
											</Link>
										</h3>
										<p className="mt-1 text-[13px] text-slate-500">
											{map.source.source} ·{" "}
											{map.source.year} · by{" "}
											{map.areaNoun}
										</p>
										<p className="mt-3 text-[14px] leading-relaxed text-slate-600">
											{mapCardSentence(
												location,
												map,
												extremes.get(map.slug) != null,
											)}
										</p>
										{extremes.get(map.slug) && (
											<>
												{rankedValueLabel(map) !==
													map.name && (
													<p className="mt-4 -mb-1.5 text-[12px] font-semibold tracking-wide text-slate-500">
														{rankedValueLabel(map)}
													</p>
												)}
												<dl className="mt-3 space-y-1 text-[14px]">
													<Extreme
														label="Highest"
														row={
															extremes.get(
																map.slug,
															)!.highest
														}
													/>
													<Extreme
														label="Lowest"
														row={
															extremes.get(
																map.slug,
															)!.lowest
														}
													/>
												</dl>
												<Link
													href={`/maps/${location.slug}/${map.slug}`}
													className={`mt-3 inline-block text-[13px] text-slate-600 ${linkClass}`}
												>
													Every {rankedAreaNoun(map)}{" "}
													ranked
												</Link>
											</>
										)}
									</Card>
								))}
							</div>
						</section>
					))}

					<section className="mt-12">
						<h2 className="text-[22px] font-semibold tracking-tight text-slate-900">
							More places
						</h2>
						<ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[14px] text-slate-600">
							{neighbours.map((other) => (
								<li key={other.slug}>
									<Link
										href={`/maps/${other.slug}`}
										className={linkClass}
									>
										{other.name}
									</Link>
								</li>
							))}
						</ul>
					</section>
				</Sheet>
			</main>
		</div>
	);
}
