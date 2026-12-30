import Link from "next/link";
import type { ReactNode } from "react";
import { ChartHint, ChartPlot } from "@/components/charts/ChartPlot";
import { LineChartTable } from "@/components/charts/LineChart";
import { Card } from "@/components/docs/Page";
import ComparePicker from "@/components/places/ComparePicker";
import PlaceMap from "@/components/places/PlaceMap";
import { compareHref } from "@/lib/places/compare";
import {
	linkClass,
	PlaceHeader,
	PlaceLink,
	Section,
} from "@/components/places/PlaceUi";
import { CAPPED_NOTE, SpreadStrip } from "@/components/places/SpreadStrip";
import {
	placeHeadlines,
	rankPhrase,
	type PlaceHeadline,
} from "@/lib/places/headlines";
import {
	compareTrends,
	PAIR_COLOURS,
	type ComparedTrend,
} from "@/lib/places/compareTrends";
import { areaKindName, geographyNoun } from "@/lib/places/labels";
import { placeTrends } from "@/lib/places/trends";
import type {
	AreaProfile,
	BoundingBox,
	PlaceIndexEntry,
} from "@uk-data-atlas/catalogue/place-profile";

const union = (a: BoundingBox, b: BoundingBox): BoundingBox => [
	Math.min(a[0], b[0]),
	Math.min(a[1], b[1]),
	Math.max(a[2], b[2]),
	Math.max(a[3], b[3]),
];

const whole = (value: number) => Math.round(value).toLocaleString("en-GB");

/** The council a ward or parish sits in. */
const councilOf = (profile: AreaProfile) =>
	profile.geography === "localAuthority"
		? undefined
		: profile.parents.find(
				(parent) => parent.geography === "localAuthority",
			);

type Two = [ReactNode, ReactNode];

function Dot({ index }: { index: number }) {
	return (
		<i
			aria-hidden
			className="mr-2 inline-block size-2.5 rounded-full"
			style={{ background: PAIR_COLOURS[index] }}
		/>
	);
}

/** A side-by-side row: a label, each area's value, and anything comparing them. */
function Row({
	label,
	values,
	children,
	wide = false,
}: {
	label: ReactNode;
	values: Two;
	children?: ReactNode;
	/** Whether the table has a last column for the comparison. */
	wide?: boolean;
}) {
	return (
		<div
			className={`grid grid-cols-2 items-center gap-x-6 gap-y-2 px-4 py-3 ${wide ? "sm:grid-cols-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_minmax(0,1.3fr)]" : "sm:grid-cols-[minmax(0,0.7fr)_minmax(0,1fr)_minmax(0,1fr)]"}`}
		>
			<div className="col-span-2 min-w-0 empty:hidden sm:col-span-1 sm:empty:block">
				{label}
			</div>
			{values.map((value, index) => (
				<div key={index} className="min-w-0 text-[15px] text-slate-900">
					{value}
				</div>
			))}
			{children && (
				<div className="col-span-2 sm:col-span-3 lg:col-span-1">
					{children}
				</div>
			)}
		</div>
	);
}

function Figure({ headline }: { headline: PlaceHeadline | undefined }) {
	if (!headline) return <span className="text-slate-400">No figure</span>;
	const { national } = headline;
	const rank = `${rankPhrase(national.rank, national.of, headline.ends)} of ${national.of.toLocaleString("en-GB")}`;
	return (
		<>
			<span className="text-[17px] font-semibold tabular-nums">
				{headline.value}
			</span>
			<span className="block text-[12.5px] text-slate-500">
				{national.href ? (
					<Link href={national.href} className="link-underline">
						{rank}
					</Link>
				) : (
					rank
				)}
			</span>
		</>
	);
}

const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/** Where each area's value falls among every area's. */
function SpreadLine({
	headlines,
	headline,
}: {
	headlines: readonly (PlaceHeadline | undefined)[];
	/** Either area's, as both share a scale. */
	headline: PlaceHeadline;
}) {
	const [a, b] = headlines.map(
		(item, index) =>
			item && {
				position: item.spread.position,
				colour: PAIR_COLOURS[index],
			},
	);
	const only = a ?? b;
	if (!only) return null;
	return (
		<div aria-hidden className="text-[12px] text-slate-500">
			<SpreadStrip
				spread={headline.spread}
				markers={a && b ? [a, b] : [only]}
			/>
			<div className="flex justify-between">
				<span>{capital(headline.ends[1])}</span>
				<span>{capital(headline.ends[0])}</span>
			</div>
		</div>
	);
}

function Trend({
	trend: { chart, sources, estimated },
}: {
	trend: ComparedTrend;
}) {
	return (
		<article className="min-w-0">
			<h3 className="text-[16px] font-semibold text-slate-900">
				{chart.title}
			</h3>
			<p className="mt-1 flex flex-wrap gap-x-4 text-[13px] text-slate-600">
				{chart.series.map(({ name }, index) => (
					<span key={name}>
						<Dot index={index} />
						{name}
					</span>
				))}
			</p>
			<ChartPlot
				chart={chart}
				named={false}
				className="mt-10 h-56 sm:h-72"
			/>
			<p className="mt-4 mb-2 text-[13px] text-slate-500">
				Source:{" "}
				{sources.map(({ url, name, publisher }, index) => (
					<span key={url}>
						{index > 0 && ", "}
						<a href={url} className="link-underline">
							{publisher}, {name}
						</a>
					</span>
				))}
				{estimated &&
					". Some earlier figures are estimated onto today's boundaries"}
			</p>
			<LineChartTable chart={chart} />
		</article>
	);
}

export async function ComparePlacesPage({
	a,
	b,
}: {
	a: AreaProfile;
	b: AreaProfile;
}) {
	const [aHeadlines, bHeadlines, aTrends, bTrends] = await Promise.all([
		placeHeadlines(a.code, a.geography),
		placeHeadlines(b.code, b.geography),
		placeTrends(a.code),
		placeTrends(b.code),
	]);
	const trends = compareTrends([a.name, b.name], aTrends, bTrends);
	const byMap = (headlines: PlaceHeadline[]) =>
		new Map(headlines.map((headline) => [headline.map, headline]));
	const [aFigures, bFigures] = [byMap(aHeadlines), byMap(bHeadlines)];
	const maps = [...new Set([...aFigures.keys(), ...bFigures.keys()])].map(
		(map) => (aFigures.get(map) ?? bFigures.get(map))!,
	);

	const plural = geographyNoun(a.geography, true);
	const title = `${a.name} vs ${b.name}`;
	const path = compareHref(a.code, b.code);
	const pair = [a, b] as const;
	const shapes = pair.flatMap((profile, index) =>
		profile.outline
			? [
					{
						code: profile.code,
						name: profile.name,
						outline: profile.outline,
						colour: PAIR_COLOURS[index],
					},
				]
			: [],
	);
	const councils = pair.map(councilOf);

	const facts: { label: string; values: Two }[] = [
		{
			label: "Kind",
			values: [areaKindName(a), areaKindName(b)],
		},
		{
			label: "Code",
			values: [a.code, b.code],
		},
		...(councils.some(Boolean)
			? [
					{
						label: "Council",
						values: councils.map((council) =>
							council ? (
								<PlaceLink href={`/places/${council.code}`}>
									{council.name}
								</PlaceLink>
							) : (
								"None"
							),
						) as Two,
					},
				]
			: []),
		...(a.population || b.population
			? [
					{
						label: "Population",
						values: pair.map((profile) =>
							profile.population
								? `${whole(profile.population.value)} (${profile.population.year})`
								: "No estimate",
						) as Two,
					},
				]
			: []),
		...(a.areaKm2 || b.areaKm2
			? [
					{
						label: "Area",
						values: pair.map((profile) =>
							profile.areaKm2
								? `${profile.areaKm2.toLocaleString("en-GB", { maximumFractionDigits: 1 })} km²`
								: "Not known",
						) as Two,
					},
				]
			: []),
		...(a.population && a.areaKm2 && b.population && b.areaKm2
			? [
					{
						label: "People per km²",
						values: pair.map((profile) =>
							whole(profile.population!.value / profile.areaKm2!),
						) as Two,
					},
				]
			: []),
	];

	const names = pair.map((profile, index) => (
		<Link
			key={profile.code}
			href={`/places/${profile.code}`}
			className={`${linkClass} font-semibold`}
		>
			<Dot index={index} />
			{profile.name}
		</Link>
	)) as Two;
	const entry = (profile: AreaProfile): PlaceIndexEntry => [
		profile.code,
		profile.name,
		profile.geography,
		councilOf(profile)?.name ?? null,
		0,
		null,
	];

	return (
		<>
			<PlaceHeader
				path={path}
				place={{ name: title, bbox: union(a.bbox, b.bbox) }}
				trail={[
					{ label: "Places", href: "/places" },
					{ label: "Compare", href: "/places/compare" },
					{ label: title },
				]}
				eyebrow={`Compare ${plural}`}
				title={title}
				lede="Side by side, with where each ranks. Change either place to compare another."
				pill={null}
			/>
			<div className="mt-6 max-w-[760px]">
				<ComparePicker
					key={path}
					current={[entry(a), entry(b)]}
					colours={PAIR_COLOURS}
				/>
			</div>
			<div className="mt-8 grid items-start gap-6 lg:grid-cols-2">
				{shapes.length > 0 && (
					<Card className="p-1.5">
						<PlaceMap
							shapes={shapes}
							bbox={union(a.bbox, b.bbox)}
							label={title}
							geography={a.geography}
						/>
					</Card>
				)}
				<Card className="divide-y divide-slate-900/[0.06]">
					<Row label={null} values={names} />
					{facts.map((fact) => (
						<Row
							key={fact.label}
							label={
								<span className="text-[13px] text-slate-500">
									{fact.label}
								</span>
							}
							values={fact.values}
						/>
					))}
				</Card>
			</div>
			{maps.length > 0 && (
				<Section id="figures" title="Key figures">
					<p>
						The lines show the value of every{" "}
						{geographyNoun(a.geography)} with a figure, and are
						stronger where several are close together. {a.name} and{" "}
						{b.name} are in colour.
						{maps.some(({ spread }) => spread.capped) &&
							` ${CAPPED_NOTE}`}
					</p>
					<Card className="mt-4 divide-y divide-slate-900/[0.06]">
						<Row wide label={null} values={names} />
						{maps.map((headline) => {
							const figures = [
								aFigures.get(headline.map),
								bFigures.get(headline.map),
							] as const;
							return (
								<Row
									key={headline.map}
									wide
									label={
										<>
											<p className="text-[14.5px] font-medium text-slate-900">
												{headline.label}
												<span className="ml-2 text-[12px] font-normal text-slate-400 tabular-nums">
													{headline.year}
												</span>
											</p>
											<p className="text-[12.5px] leading-snug text-slate-500">
												{headline.about}
											</p>
										</>
									}
									values={[
										<Figure
											key="a"
											headline={figures[0]}
										/>,
										<Figure
											key="b"
											headline={figures[1]}
										/>,
									]}
								>
									<SpreadLine
										headlines={figures}
										headline={headline}
									/>
								</Row>
							);
						})}
					</Card>
				</Section>
			)}
			{trends.length > 0 && (
				<Section id="trends" title="Over the years">
					<p>
						<ChartHint />
					</p>
					<div className="mt-6 grid gap-x-14 gap-y-12 lg:grid-cols-2">
						{trends.map((trend) => (
							<Trend key={trend.key} trend={trend} />
						))}
					</div>
				</Section>
			)}
		</>
	);
}
