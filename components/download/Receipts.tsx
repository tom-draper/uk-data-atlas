"use client";

import { type ReactNode, useState } from "react";
import ShowSql from "@/components/download/ShowSql";
import type { Receipt } from "@/lib/download/receipts.server";

/** Teeth along the bottom edge, as a till leaves them. */
const TORN =
	"conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) 50% 100% / 14px 51% repeat-x, linear-gradient(#000 0 0) top / 100% calc(100% - 8px) no-repeat";

/** A label and its value, joined by a dotted line where they share one. */
function Line({ label, children }: { label: string; children: string }) {
	return (
		<div className="flex items-baseline gap-2">
			<dt className="shrink-0 text-slate-500">{label}</dt>
			<span
				aria-hidden
				className="min-w-4 flex-1 border-b border-dotted border-slate-900/30"
			/>
			<dd className="text-right text-slate-900">{children}</dd>
		</div>
	);
}

/** The newest figures held, and the receipt for the one chosen. */
export default function Receipts({
	receipts,
	place,
	release,
	children,
}: {
	receipts: readonly Receipt[];
	place: string;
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
					<span>Pick a figure for {place}</span>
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
				<div className="overflow-hidden border-t-4 border-slate-900/20 px-1.5 pb-3">
					<div
						key={receipt.measure}
						aria-live="polite"
						className="motion-safe:animate-[receipt-print_600ms_cubic-bezier(0.2,0.7,0.3,1)]"
						style={{
							filter: "drop-shadow(0 6px 10px rgba(15,23,42,0.13))",
						}}
					>
						<div
							className="bg-white px-6 pt-7 pb-9 font-[ui-monospace,SFMono-Regular,Menlo,Consolas,monospace] text-[12.5px] leading-[1.55]"
							style={{
								mask: TORN,
								WebkitMask: TORN,
							}}
						>
							<p className="text-center text-slate-500">
								UK DATA ATLAS
								<span className="block">{release}</span>
							</p>
							<p className="mt-6 text-center text-slate-700">
								{receipt.label}, {place}
							</p>
							<p className="mt-2 text-center text-[42px] leading-none font-semibold tracking-tight text-slate-900 tabular-nums">
								{receipt.value}
							</p>
							<p className="mt-2 text-center text-slate-500">
								{receipt.unit}
							</p>
							<dl className="mt-6 grid gap-2 border-t border-dashed border-slate-900/25 pt-5">
								<Line label="Period">{receipt.period}</Line>
								<Line label="Method">{receipt.method}</Line>
								<Line label="Licence">OGL v3.0</Line>
								<Line label="Commercial use">Yes</Line>
							</dl>
							<dl className="mt-5 grid gap-4 border-t border-dashed border-slate-900/25 pt-5">
								<div>
									<dt className="text-slate-500">
										How it got here
									</dt>
									<dd className="text-slate-900">
										{receipt.working}
									</dd>
								</div>
								<div>
									<dt className="text-slate-500">
										Credit to print
									</dt>
									<dd className="text-[11.5px] text-slate-700">
										{receipt.credit}
									</dd>
								</div>
							</dl>
						</div>
					</div>
				</div>
				<ShowSql sql={receipt.sql} />
			</div>
			<style>{`@keyframes receipt-print{from{transform:translateY(-100%)}}`}</style>
		</div>
	);
}
