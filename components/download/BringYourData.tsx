"use client";

import { Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import ShowSql from "@/components/download/ShowSql";
import { paperCard } from "@/lib/docs/theme";
import {
	COLUMNS,
	COLUMN_IDS,
	CUSTOMERS,
	IMPORT,
	RETIRED,
	enrichSql,
	type ColumnId,
} from "@/lib/download/enrich";

const letterOf = (index: number) => String.fromCharCode(65 + index);

const cell =
	"h-9 border-r border-b border-slate-900/[0.1] px-3 py-1.5 text-left";
/** The postcodes stay put while the added columns scroll past them. */
const pinned = `${cell} sticky left-0 z-10 bg-white`;
const edge = `${cell} bg-slate-900/[0.045] text-center font-normal text-slate-500`;

/** A reader's own file, taking on columns from the database. */
export default function BringYourData() {
	const [added, setAdded] = useState<readonly ColumnId[]>([
		"council",
		"deprivation",
	]);
	const next = COLUMN_IDS.find((id) => !added.includes(id));
	const sheet = useRef<HTMLDivElement>(null);
	const toggle = (id: ColumnId) => {
		// A new column lands at the far end, which a phone can't see.
		requestAnimationFrame(() =>
			sheet.current?.scrollTo({
				left: sheet.current.scrollWidth,
				behavior: "smooth",
			}),
		);
		setAdded(
			added.includes(id)
				? added.filter((other) => other !== id)
				: [...added, id],
		);
	};
	return (
		<div className="min-w-0">
			<div
				role="group"
				aria-label="Columns to add"
				className="flex flex-wrap gap-2"
			>
				{COLUMN_IDS.map((id) => {
					const active = added.includes(id);
					const Icon = active ? X : Plus;
					return (
						<button
							key={id}
							type="button"
							aria-pressed={active}
							onClick={() => toggle(id)}
							className={`flex cursor-pointer items-center gap-1.5 rounded-full border py-2 pr-4 pl-3 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
								active
									? "border-emerald-700/40 bg-emerald-50 text-emerald-800"
									: "border-slate-900/10 bg-white/50 text-slate-600 hover:bg-white/90 hover:text-slate-900"
							}`}
						>
							<Icon aria-hidden className="h-3.5 w-3.5" />
							{COLUMNS[id].label}
						</button>
					);
				})}
			</div>
			<div className="mt-5 overflow-hidden rounded-lg" style={paperCard}>
				<p className="flex items-center justify-between gap-4 border-b border-slate-900/[0.1] px-4 py-2.5 text-[13px]">
					<span className="font-medium text-slate-800">
						customers.csv
					</span>
					<span className="text-slate-500">
						Stays on your computer
					</span>
				</p>
				<div ref={sheet} className="docs-scroll overflow-x-auto">
					<table className="w-full border-separate border-spacing-0 text-[13.5px] whitespace-nowrap text-slate-800">
						<thead>
							<tr aria-hidden className="text-[12px]">
								<td className={`${edge} w-10 px-0`} />
								{["postcode", "orders", ...added].map(
									(id, index) => (
										<td key={id} className={edge}>
											{letterOf(index)}
										</td>
									),
								)}
								<td
									className={`${edge} hidden w-full border-r-0 sm:table-cell`}
								/>
							</tr>
							<tr>
								<td
									aria-hidden
									className={`${edge} px-0 text-[12px]`}
								>
									1
								</td>
								<th
									scope="col"
									className={`${pinned} font-semibold`}
								>
									Postcode
								</th>
								<th
									scope="col"
									className={`${cell} text-right font-semibold`}
								>
									Orders
								</th>
								{added.map((id) => (
									<th
										key={id}
										scope="col"
										className={`${cell} bg-emerald-600/[0.13] font-semibold text-emerald-900 motion-safe:animate-[column-in_450ms_ease-out_backwards]`}
									>
										{COLUMNS[id].label}
										<span className="block text-[12px] font-normal text-emerald-800/80">
											{COLUMNS[id].about}
										</span>
									</th>
								))}
								<td className="hidden border-b border-slate-900/[0.1] px-3 sm:table-cell">
									{next && (
										<button
											type="button"
											onClick={() => toggle(next)}
											className="flex cursor-pointer items-center gap-1 rounded text-[13px] font-medium text-emerald-700 hover:text-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
										>
											<Plus
												aria-hidden
												className="h-3.5 w-3.5"
											/>
											{COLUMNS[next].label}
										</button>
									)}
								</td>
							</tr>
						</thead>
						<tbody>
							{CUSTOMERS.map(([postcode, orders], row) => (
								<tr key={postcode}>
									<td
										aria-hidden
										className={`${edge} px-0 text-[12px]`}
									>
										{row + 2}
									</td>
									<th
										scope="row"
										className={`${pinned} font-normal`}
									>
										{postcode}
										{postcode === RETIRED.postcode && (
											<span className="ml-2.5 hidden rounded-full bg-amber-500/15 px-2 py-0.5 text-[11.5px] text-amber-800 sm:inline">
												Retired
											</span>
										)}
									</th>
									<td
										className={`${cell} text-right tabular-nums`}
									>
										{orders}
									</td>
									{added.map((id) => {
										const value = COLUMNS[id].values[row];
										const number =
											typeof value === "number";
										return (
											<td
												key={id}
												className={`${cell} bg-emerald-600/[0.05] motion-safe:animate-[column-in_450ms_ease-out_backwards] ${number ? "text-right tabular-nums" : ""}`}
												style={{
													animationDelay: `${(row + 1) * 45}ms`,
												}}
											>
												{number
													? (COLUMNS[id].format?.(
															value,
														) ?? value)
													: value}
											</td>
										);
									})}
									<td className="hidden border-b border-slate-900/[0.1] sm:table-cell" />
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</div>
			<p className="mt-3 max-w-[760px] text-[13px] leading-[1.6] text-slate-500">
				The orders are made up, everything in green is real.{" "}
				{RETIRED.postcode} was withdrawn in {RETIRED.since} and still
				finds its place. Decile 1 is the most deprived tenth of
				neighbourhoods in England.
			</p>
			<ShowSql sql={`${IMPORT}\n\n${enrichSql(added)}`} />
			<style>{`@keyframes column-in{from{opacity:0;transform:translateX(-14px)}}`}</style>
		</div>
	);
}
