import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/docs/Page";
import PlaceMap from "@/components/places/PlaceMap";
import {
	linkClass,
	PlaceHeader,
	PlaceLink,
	Section,
} from "@/components/places/PlaceUi";
import {
	placeHeadlines,
	rankPhrase,
	type PlaceHeadline,
} from "@/lib/places/headlines";
import { areaKindName, geographyNoun } from "@/lib/places/labels";
import type {
	AreaProfile,
	BoundingBox,
} from "@uk-data-atlas/catalogue/place-profile";

/** "/places/compare/E08000035-vs-E08000003", the lower code first. */
export const compareHref = (a: string, b: string) =>
	`/places/compare/${[a, b].sort().join("-vs-")}`;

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

/** A side-by-side row: a label, then each area's value. */
function Row({
	label,
	values,
}: {
	label: ReactNode;
	values: [ReactNode, ReactNode];
}) {
	return (
		<div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-6 gap-y-1 px-4 py-3 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)]">
			<div className="col-span-2 min-w-0 sm:col-span-1">{label}</div>
			{values.map((value, index) => (
				<div key={index} className="min-w-0 text-[15px] text-slate-900">
					{value}
				</div>
			))}
		</div>
	);
}

function Figure({ headline }: { headline: PlaceHeadline | undefined }) {
	if (!headline) return <span className="text-slate-400">No figure</span>;
	const { national } = headline;
	const rank = `${rankPhrase(national.rank, national.of, headline.ends)} of ${national.of.toLocaleString("en-GB")}`;
	return (
		<>
			<span className="font-semibold tabular-nums">{headline.value}</span>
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

export async function ComparePlacesPage({
	a,
	b,
}: {
	a: AreaProfile;
	b: AreaProfile;
}) {
	const [aHeadlines, bHeadlines] = await Promise.all([
		placeHeadlines(a.code, a.geography),
		placeHeadlines(b.code, b.geography),
	]);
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
	const shapes = pair.flatMap((profile) =>
		profile.outline
			? [
					{
						code: profile.code,
						name: profile.name,
						outline: profile.outline,
					},
				]
			: [],
	);
	const councils = pair.map(councilOf);

	const facts: { label: string; values: [ReactNode, ReactNode] }[] = [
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
						) as [ReactNode, ReactNode],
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
						) as [ReactNode, ReactNode],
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
						) as [ReactNode, ReactNode],
					},
				]
			: []),
		...(a.population && a.areaKm2 && b.population && b.areaKm2
			? [
					{
						label: "People per km²",
						values: pair.map((profile) =>
							whole(profile.population!.value / profile.areaKm2!),
						) as [ReactNode, ReactNode],
					},
				]
			: []),
	];

	return (
		<>
			<PlaceHeader
				path={path}
				place={{ name: title, bbox: union(a.bbox, b.bbox) }}
				trail={[
					{ label: "Places", href: "/places" },
					{ label: a.name, href: `/places/${a.code}` },
					{ label: `vs ${b.name}` },
				]}
				eyebrow={`Compare ${plural}`}
				title={title}
				lede={`${a.name} and ${b.name} side by side: their size, population and key figures, with where each ranks among every ${geographyNoun(a.geography)}.`}
				pill={null}
			/>
			{shapes.length > 0 && (
				<Card className="mt-8 max-w-[1000px] p-1.5">
					<PlaceMap
						shapes={shapes}
						bbox={union(a.bbox, b.bbox)}
						label={title}
						geography={a.geography}
					/>
				</Card>
			)}
			<div className="max-w-[1000px]">
				<Card className="mt-8 divide-y divide-slate-900/[0.06]">
					<Row
						label={null}
						values={
							pair.map((profile) => (
								<Link
									key={profile.code}
									href={`/places/${profile.code}`}
									className={`${linkClass} font-semibold`}
								>
									{profile.name}
								</Link>
							)) as [ReactNode, ReactNode]
						}
					/>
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
				{maps.length > 0 && (
					<Section id="figures" title="Key figures">
						<p>
							Each rank is among every{" "}
							{geographyNoun(a.geography)} the map covers, and
							links to its full table.
						</p>
						<Card className="mt-4 divide-y divide-slate-900/[0.06]">
							{maps.map((headline) => (
								<Row
									key={headline.map}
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
											headline={aFigures.get(
												headline.map,
											)}
										/>,
										<Figure
											key="b"
											headline={bFigures.get(
												headline.map,
											)}
										/>,
									]}
								/>
							))}
						</Card>
					</Section>
				)}
				<p className="mt-10 text-[14px] text-slate-600">
					More on each:{" "}
					<PlaceLink href={`/places/${a.code}`}>{a.name}</PlaceLink>{" "}
					and{" "}
					<PlaceLink href={`/places/${b.code}`}>{b.name}</PlaceLink>,
					with their boundary history, neighbours and data. Compare
					other {plural} from either page.
				</p>
			</div>
		</>
	);
}
