import Link from "next/link";
import type { RankingRow } from "@/lib/atlas/rankingRows";

export const rankingLinkClass = "link-underline";

/** One area's row in a ranking table, on the server or once loaded. */
export function RankingRowView({
	row,
	scale,
}: {
	row: RankingRow;
	/** The value a full bar stands for; no bar when null. */
	scale: number | null;
}) {
	const value = row.keys[0];
	return (
		<tr className="hover:bg-white/60">
			<td className="px-4 py-2 tabular-nums text-slate-500">
				{row.rank}
			</td>
			<td className="py-2 pr-2 pl-4 font-medium break-words sm:pr-4 text-slate-900">
				{row.href ? (
					<Link href={row.href} className={rankingLinkClass}>
						{row.name}
					</Link>
				) : (
					row.name
				)}
				{row.note && (
					<span className="block font-normal text-slate-500 sm:ml-2 sm:inline">
						{row.note}
					</span>
				)}
			</td>
			{scale !== null && (
				<td aria-hidden className="py-2 sm:pl-4">
					{typeof value === "number" && (
						<span className="block h-2 overflow-hidden rounded-full bg-slate-900/[0.08]">
							<span
								className="block h-full rounded-full bg-slate-500"
								style={{ width: `${(value / scale) * 100}%` }}
							/>
						</span>
					)}
				</td>
			)}
			<td className="px-4 py-2 text-right whitespace-nowrap tabular-nums">
				{row.value}
			</td>
			{row.extra.map((value, index) => (
				<td
					key={index}
					className="hidden px-4 py-2 text-right whitespace-nowrap tabular-nums text-slate-600 sm:table-cell"
				>
					{value}
				</td>
			))}
		</tr>
	);
}
