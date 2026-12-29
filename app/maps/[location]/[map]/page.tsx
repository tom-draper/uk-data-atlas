import type { Metadata } from "next";
import Link from "next/link";
import Navigation from "@/components/navigation/Navigation";
import { Breadcrumbs, Card, Sheet } from "@/components/docs/Page";
import { rankingLinkClass } from "@/components/maps/RankingRowView";
import { RankingLinks } from "@/components/maps/RankingLinks";
import RankingMap from "@/components/maps/RankingMap";
import RankingTable from "@/components/maps/RankingTable";
import {
	RankingSummary,
	summaryPositions,
} from "@/components/maps/RankingSummary";
import {
	atlasHref,
	atlasVizFor,
	isIndexedLocation,
	locationLabel,
} from "@/lib/atlas/pages";
import { locationBounds, rankingMapKey } from "@/lib/atlas/rankingMap";
import { isIndexedRanking } from "@/lib/atlas/rankingPages";
import {
	barScale,
	isLongRanking,
	rankingRow,
	resolveRanking,
	SERVER_ROWS,
} from "@/lib/atlas/rankingRows";
import {
	isMapped,
	LEVEL_NOUNS,
	rankedValueLabel,
	rankingNote,
	rankingTitle,
} from "@/lib/atlas/rankings";
import { atlasMapFigure } from "@/lib/atlas/snippets";
import { JsonLd, rankingJsonLd } from "@/lib/atlas/structuredData";
import { OFFICIAL_NAMES } from "@/lib/reference/officialNames";
import { pageMetadata, titleCase } from "@/lib/site";

type Params = Promise<{ location: string; map: string }>;

// Over a thousand pages: each renders on its first visit and is cached.
export function generateStaticParams() {
	return [];
}

/**
 * "Emissions per person (CO2e)" reads "emissions per person (CO2e)"; a label
 * led by a name, such as "White British residents", keeps its capitals.
 */
const midSentence = (label: string) =>
	/^[A-Z][a-z]* [^A-Z]/.test(label)
		? label[0]!.toLowerCase() + label.slice(1)
		: label;

/** The areas a ranking's structured data lists, from the top. */
const LEADERS = 10;

async function resolvePage(params: Params) {
	const resolved = await resolveRanking(await params);
	const { location, map, period, ranking } = resolved;
	const plural = LEVEL_NOUNS[ranking.level].many;
	const place = `${rankingTitle(map, period)} in ${locationLabel(location)}`;
	const subject = `${place}: ${titleCase(plural)} Ranked`;
	// The map's figure is of its latest period.
	const figure =
		ranking.period === undefined ? atlasMapFigure(location, map) : null;
	// Its year, where neither the title nor the figure gives it.
	const rankedBy = `${midSentence(rankedValueLabel(map))}${isMapped(map) ? "" : ` (${map.periods[0]})`}`;
	return { ...resolved, plural, subject, place, figure, rankedBy };
}

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const { location, key, areas, plural, place, figure, rankedBy } =
		await resolvePage(params);
	const lead = `All ${areas.length} ${plural} in ${locationLabel(location)} ranked by ${rankedBy}, from ${areas[0].name} to ${areas.at(-1)!.name}.`;
	return pageMetadata({
		// This segment has its own opengraph-image.
		image: null,
		// Short, so a search result is less likely to cut it off.
		subject: `${place}, Ranked`,
		description: figure ? `${figure} ${lead}` : lead,
		path: `/maps/${location.slug}/${key}`,
		robots:
			isIndexedRanking(areas.length) && isIndexedLocation(location)
				? undefined
				: { index: false, follow: true },
	});
}

export default async function RankingPage({ params }: { params: Params }) {
	const resolved = await resolvePage(params);
	const {
		location,
		map,
		period,
		key,
		ranking,
		areas,
		plural,
		subject,
		figure,
		rankedBy,
	} = resolved;
	const nouns = LEVEL_NOUNS[ranking.level];
	const columns = ranking.columns ?? [];
	const heading = subject.split(": ");
	const long = isLongRanking(areas);
	const shown = long ? SERVER_ROWS : areas.length;
	const row = (index: number) => rankingRow(resolved, areas[index]!, index);
	const rows = areas.slice(0, shown).map((_, index) => row(index));
	const note = rankingNote(map);
	const officialName = OFFICIAL_NAMES[map.dataset];
	const positions = summaryPositions(areas.length);
	const undrawn = areas.filter(({ shape }) => !shape).length;
	const mapped = ranking.tiles !== undefined && undrawn < areas.length;
	const mapKey = mapped ? rankingMapKey(map, ranking, areas) : null;

	return (
		<div className="min-h-screen bg-page text-slate-700">
			<JsonLd
				data={rankingJsonLd(
					location,
					map,
					subject,
					areas.length,
					rows.slice(0, LEADERS),
					key,
				)}
			/>
			<Navigation />
			<main className="mx-auto max-w-[1480px] px-3 sm:px-4">
				<Sheet>
					<Breadcrumbs
						trail={[
							{ label: "Maps", href: "/maps" },
							{
								label: location.name,
								href: `/maps/${location.slug}`,
							},
							{ label: rankingTitle(map, period) },
						]}
					/>
					<div className="max-w-[760px]">
						<h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight text-slate-900 sm:text-[38px]">
							{heading[0]}
							<span className="block text-slate-500">
								All {areas.length.toLocaleString("en-GB")}{" "}
								{heading[1]}
							</span>
						</h1>
						{figure && (
							<p className="mt-4 text-[17px] leading-[1.7] text-slate-700">
								{figure}
							</p>
						)}
						<p className="mt-3 text-[15px] leading-[1.7] text-slate-600">
							All {areas.length.toLocaleString("en-GB")} {plural}{" "}
							in {locationLabel(location)}, ranked by {rankedBy}.
							Data:{" "}
							<a
								href={map.source.sourceUrl}
								target="_blank"
								rel="noopener noreferrer"
								className={rankingLinkClass}
							>
								{officialName ?? map.source.source}
							</a>
							{officialName && `, ${map.source.source}`} (
							{map.source.year}),{" "}
							<a
								href={map.source.licenceUrl}
								target="_blank"
								rel="noopener noreferrer"
								className={rankingLinkClass}
							>
								{map.source.licence}
							</a>
							.
						</p>
						<Link
							href={
								isMapped(map)
									? atlasHref(
											location.name,
											atlasVizFor(map, period),
										)
									: `/atlas/${location.slug}`
							}
							className="mt-6 inline-flex items-center rounded-md bg-slate-900 px-4 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-slate-800"
						>
							{isMapped(map)
								? "Explore in the atlas"
								: "Open the atlas"}
						</Link>
					</div>

					<div
						className={
							mapKey && positions
								? "mt-9 grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-6"
								: "mt-9 max-w-[900px]"
						}
					>
						{mapKey && (
							<RankingMap
								url={`/data/rankings/${location.slug}/${key}/areas`}
								bounds={locationBounds(location)}
								label={`${rankingTitle(map, period)} in ${locationLabel(location)}, by ${nouns.one}`}
								total={areas.length}
								keyTitle={
									mapKey.byWinner
										? `${titleCase(plural)} won`
										: rankedValueLabel(map)
								}
								valueLabel={rankedValueLabel(map)}
								entries={mapKey.entries}
								note={
									undrawn > 0
										? `${undrawn} ${undrawn === 1 ? nouns.one : plural} in the table ${undrawn === 1 ? "isn't" : "aren't"} on the map, as we don't have ${undrawn === 1 ? "its" : "their"} boundary.`
										: undefined
								}
							/>
						)}
						{positions && (
							<RankingSummary
								one={nouns.one}
								rows={{
									top: positions.top.map(row),
									bottom: positions.bottom.map(row),
									middle: row(positions.middle),
								}}
								className=""
								stacked={mapKey !== null}
							/>
						)}
					</div>

					<Card
						className={`mt-9 ${columns.length > 1 ? "max-w-[1180px]" : "max-w-[900px]"}`}
					>
						<RankingTable
							initial={rows}
							total={areas.length}
							url={
								long
									? `/data/rankings/${location.slug}/${key}`
									: null
							}
							noun={plural}
							nameLabel={titleCase(nouns.one)}
							valueLabel={rankedValueLabel(map)}
							columns={columns.map((column) => column.label)}
							scale={barScale(areas)}
						/>
					</Card>
					<p className="mt-3 text-[13px] text-slate-500">
						<a
							href={`/data/rankings/${location.slug}/${key}/csv`}
							download
							className={rankingLinkClass}
						>
							Download all {areas.length.toLocaleString("en-GB")}{" "}
							{plural} as CSV
						</a>
						. If you reuse it, credit {map.source.source} (
						{map.source.licence}).
					</p>

					<RankingLinks
						location={location}
						map={map}
						period={period}
					/>

					<section className="mt-9 max-w-[760px]">
						<h2 className="text-[13px] font-semibold tracking-wide text-slate-500">
							About the data
						</h2>
						<p className="mt-2 text-[15px] leading-[1.7] text-slate-600">
							{map.source.description}
						</p>
						{note && (
							<p className="mt-2 text-[15px] leading-[1.7] text-slate-600">
								{note}
							</p>
						)}
					</section>
				</Sheet>
			</main>
		</div>
	);
}
