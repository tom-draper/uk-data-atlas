import Link from "next/link";
import {
	RankingSummary,
	summaryPositions,
} from "@/components/maps/RankingSummary";
import { atlasHref, atlasVizFor } from "@/lib/atlas/pages";
import {
	type RankingRow,
	rankingRow,
	resolveRanking,
} from "@/lib/atlas/rankingRows";
import { isDerived, isMapped, LEVEL_NOUNS } from "@/lib/atlas/rankings";
import type { TopicRanking as Ranking } from "@/lib/topics/topics";

/** The highest and lowest areas of several places, ranked together. */
async function summaryRows({ map, column, places }: Ranking) {
	const resolved = await Promise.all(
		places.map((location) => resolveRanking({ location, map })),
	);
	const [first] = resolved;
	const extra = column
		? (first!.ranking.columns ?? []).findIndex(
				({ label }) => label === column,
			)
		: null;
	if (extra === -1) throw new Error(`${map} has no column ${column}`);

	const ranked = resolved
		.flatMap(({ areas }) => areas)
		.flatMap((area) => {
			const by = extra === null ? area.value : area.extra?.[extra];
			return typeof by === "number" ? [{ area, by }] : [];
		})
		.sort((a, b) => b.by - a.by);
	const positions = summaryPositions(ranked.length);
	if (!positions) throw new Error(`${map} ranks too few areas to sum up`);

	const row = (index: number): RankingRow => {
		const row = rankingRow(first!, ranked[index]!.area, index);
		return extra === null ? row : { ...row, value: row.extra[extra]! };
	};
	return {
		resolved,
		rows: {
			top: positions.top.map(row),
			bottom: positions.bottom.map(row),
			middle: row(positions.middle),
		},
	};
}

/** Where a topic's figure is highest and lowest, and the ways to see it all. */
export async function TopicRanking({ ranking }: { ranking: Ranking }) {
	const { resolved, rows } = await summaryRows(ranking);
	const { map, ranking: file } = resolved[0]!;
	const nouns = LEVEL_NOUNS[file.level];
	const linkClass = "font-medium text-slate-900 link-underline";
	return (
		<section className="mt-14">
			<h2 className="text-[20px] font-semibold tracking-tight text-slate-900">
				{ranking.title}
			</h2>
			<p className="mt-1 text-[15px] text-slate-600">{ranking.about}</p>
			<RankingSummary
				rows={rows}
				one={nouns.one}
				heading="h3"
				className="mt-4"
			/>
			<p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[14px]">
				{resolved.map(({ location, key, areas }) => (
					<Link
						key={location.slug}
						href={`/maps/${location.slug}/${key}`}
						className={linkClass}
					>
						All {areas.length.toLocaleString("en-GB")} in{" "}
						{location.name === "United Kingdom"
							? "the UK"
							: location.name}
					</Link>
				))}
				{isMapped(map) && !isDerived(map) && (
					<Link
						href={atlasHref(
							resolved[0]!.location.name,
							atlasVizFor(map),
						)}
						className={linkClass}
					>
						Open the map
					</Link>
				)}
				<span className="text-slate-500">
					Source:{" "}
					<a href={map.source.sourceUrl} className="link-underline">
						{map.source.source}
					</a>
				</span>
			</p>
		</section>
	);
}
