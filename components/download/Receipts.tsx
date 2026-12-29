"use client";

import { type ReactNode, useState } from "react";
import ReceiptSlip from "@/components/download/ReceiptSlip";
import ShowSql from "@/components/download/ShowSql";
import type { Receipt } from "@/lib/download/receipts.server";

/** The newest figures held, and the receipt for the one chosen. */
export default function Receipts({
	receipts,
	place,
	release,
	children,
}: {
	receipts: readonly Receipt[];
	place: { code: string; name: string };
	release: string;
	/** Said under the list. */
	children: ReactNode;
}) {
	const [chosen, setChosen] = useState(receipts[0].measure);
	const receipt =
		receipts.find(({ measure }) => measure === chosen) ?? receipts[0];
	return (
		<div className="grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16">
			<div className="min-w-0">
				<p className="flex justify-between gap-4 pb-2.5 text-[13px] text-slate-500">
					<span>Pick a figure for {place.name}</span>
					<span>Newest held</span>
				</p>
				<ul className="border-t border-slate-900/[0.09]">
					{receipts.map(({ measure, label, period, publisher }) => {
						const active = measure === receipt.measure;
						return (
							<li
								key={measure}
								className="border-b border-slate-900/[0.09]"
							>
								<button
									type="button"
									aria-pressed={active}
									onClick={() => setChosen(measure)}
									className={`grid w-full cursor-pointer grid-cols-[0.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-sm px-2 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
										active
											? "bg-emerald-600/[0.08]"
											: "hover:bg-slate-900/[0.03]"
									}`}
								>
									<span
										aria-hidden
										className={`h-2 w-2 rounded-full ${active ? "bg-emerald-600" : "bg-slate-900/15"}`}
									/>
									<span className="min-w-0">
										<span className="block text-[15px] font-medium text-slate-900">
											{label}
										</span>
										<span className="block truncate text-[12.5px] text-slate-500">
											{publisher}
										</span>
									</span>
									<span className="text-right text-[13.5px] text-slate-700 tabular-nums">
										{period}
									</span>
								</button>
							</li>
						);
					})}
				</ul>
				<p className="mt-4 text-[14px] text-slate-500">{children}</p>
			</div>
			<div className="mx-auto w-full max-w-[400px] min-w-0">
				<ReceiptSlip
					receipt={receipt}
					place={place}
					release={release}
				/>
				<ShowSql sql={receipt.sql} />
			</div>
		</div>
	);
}
