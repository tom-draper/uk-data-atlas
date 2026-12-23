import Link from "next/link";
import { Card } from "@/components/docs/Page";
import { Section } from "@/components/home/Section";
import { rankingRow, resolveRanking } from "@/lib/atlas/rankingRows";

const CARDS = [
	{
		title: "Life expectancy",
		about: "Years, for a baby born in 2022 to 2024",
		location: "united-kingdom",
		map: "life-expectancy",
	},
	{
		title: "Child poverty",
		about: "Children in low-income families, before housing costs",
		location: "united-kingdom",
		map: "child-poverty",
	},
	{
		title: "Full fibre broadband",
		about: "Homes and businesses that can get it",
		location: "united-kingdom",
		map: "broadband",
	},
	{
		title: "Council tax",
		about: "The yearly Band D bill in England",
		location: "england",
		map: "council-tax",
	},
	{
		title: "House prices against pay",
		about: "How many times a year's pay a home costs in England",
		location: "england",
		map: "housing-affordability",
	},
	{
		title: "Population growth",
		about: "Change in residents over ten years",
		location: "united-kingdom",
		map: "population-growth",
	},
];

async function ExtremesCard({
	title,
	about,
	location,
	map,
}: (typeof CARDS)[0]) {
	const resolved = await resolveRanking({ location, map });
	const { areas } = resolved;
	const ends = [
		["Highest", rankingRow(resolved, areas[0]!, 0)],
		["Lowest", rankingRow(resolved, areas.at(-1)!, areas.length - 1)],
	] as const;
	return (
		<Card className="relative flex flex-col p-6 transition-shadow hover:shadow-md">
			<h3 className="text-[19px] font-semibold tracking-tight text-slate-900">
				<Link
					href={`/maps/${location}/${map}`}
					className="after:absolute after:inset-0"
				>
					{title}
				</Link>
			</h3>
			<p className="mt-1 mb-5 text-[14px] leading-snug text-slate-500">
				{about}
			</p>
			<dl className="mt-auto">
				{ends.map(([end, row]) => (
					<div
						key={end}
						className="grid grid-cols-[64px_minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-slate-900/10 py-2.5 text-[15px]"
					>
						<dt className="text-[13px] text-slate-500">{end}</dt>
						<dd className="font-medium text-slate-900">
							{row.name}
						</dd>
						<dd className="font-semibold text-slate-900 tabular-nums">
							{row.value}
						</dd>
					</div>
				))}
			</dl>
			<p className="border-t border-slate-900/10 pt-3 text-[13.5px] font-medium text-slate-600">
				All {areas.length.toLocaleString("en-GB")} areas ranked
			</p>
		</Card>
	);
}

/** Where a few figures are highest and lowest, each leading to its ranking. */
export function Extremes() {
	return (
		<Section
			title="Highest and lowest"
			about="Every map comes with its full ranking."
		>
			<div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{CARDS.map((card) => (
					<ExtremesCard key={card.map} {...card} />
				))}
			</div>
		</Section>
	);
}
