import Link from "next/link";
import { Card } from "@/components/docs/Page";
import { rankingRow, resolveRanking } from "@/lib/atlas/rankingRows";
import { LEVEL_NOUNS, rankedValueLabel } from "@/lib/atlas/rankings";
import { type LinkedMeasure, measurePlace } from "@/lib/topics/topicLinks";

/** The highest and lowest areas of a measure, or how many share the place. */
async function extremes(page: string, place: string) {
	const resolved = await resolveRanking({ location: place, map: page });
	const { areas, map, ranking, location } = resolved;
	const end = (index: number) => {
		const { value, name } = rankingRow(resolved, areas[index]!, index);
		const sharing = areas.filter(
			(area, at) => rankingRow(resolved, area, at).value === value,
		).length;
		return {
			value,
			name:
				sharing > 1
					? `${sharing.toLocaleString("en-GB")} ${LEVEL_NOUNS[ranking.level].many}`
					: name,
		};
	};
	return {
		counts: rankedValueLabel(map),
		place: location.name,
		rows: [
			{ label: "Highest", ...end(0) },
			{ label: "Lowest", ...end(areas.length - 1) },
		],
	};
}

/** A measure of a topic: what it is, and where it is highest and lowest. */
export async function MeasureCard({ measure }: { measure: LinkedMeasure }) {
	const { label, about, page, href, hideExtremes } = measure;
	const place = hideExtremes ? undefined : measurePlace(page);
	const figures = place ? await extremes(page, place) : null;
	return (
		<Card className="relative flex flex-col p-5">
			<h3 className="text-[17px] font-semibold tracking-tight text-slate-900">
				<Link
					href={href}
					className="after:absolute after:inset-0 hover:underline"
				>
					{label}
				</Link>
			</h3>
			<p className="mt-0.5 mb-4 text-[14px] leading-snug text-slate-500">
				{about}
			</p>
			{figures && (
				<div className="mt-auto">
					<p className="text-[13px] text-slate-500">
						{figures.counts}, {figures.place}
					</p>
					<dl className="mt-1.5 space-y-1 text-[14.5px]">
						{figures.rows.map(({ label, name, value }) => (
							<div key={label} className="flex gap-3">
								<dt className="w-14 shrink-0 text-slate-500">
									{label}
								</dt>
								<dd className="flex min-w-0 flex-1 justify-between gap-3 text-slate-900">
									<span className="min-w-0 font-medium">
										{name}
									</span>
									<span className="shrink-0 tabular-nums">
										{value}
									</span>
								</dd>
							</div>
						))}
					</dl>
				</div>
			)}
		</Card>
	);
}
