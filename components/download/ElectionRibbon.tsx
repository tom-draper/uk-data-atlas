"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";
import type { ElectionShares } from "@/lib/download/showcase";

type Group = keyof ElectionShares["votes"];

/** Conservative hangs from the top and Labour rises from the bottom. */
const GROUPS: readonly { id: Group; label: string; colour: string }[] = [
	{ id: "con", label: "Conservative", colour: "#0575C9" },
	{ id: "other", label: "Others", colour: "var(--color-slate-300)" },
	{ id: "nat", label: "SNP and Plaid Cymru", colour: "#ffd02c" },
	{ id: "lib", label: "Liberal", colour: "#FF9A02" },
	{ id: "lab", label: "Labour", colour: "#E91D0E" },
];

/** The same groups in the order the figures are read. */
const READOUT = (["lab", "con", "lib", "nat", "other"] as const).map((group) =>
	GROUPS.find(({ id }) => id === group)!,
);

/** Years far enough apart to print under the ribbon. */
const MARKED = new Set([
	"1918",
	"1931",
	"1945",
	"1959",
	"1970",
	"1983",
	"1997",
	"2010",
	"2024",
]);

/** How much of the ribbon the open band takes, in years of width. */
const OPEN_YEARS = 7;
const YEAR = 365.25 * 24 * 60 * 60 * 1000;

const polled = (date: string) =>
	new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});

/** Every general election as a band, as wide as the parliament it began. */
export default function ElectionRibbon({
	elections,
	until,
}: {
	elections: readonly ElectionShares[];
	/** Where the last band ends. */
	until: string;
}) {
	const [selected, setSelected] = useState(() =>
		elections.findIndex(({ date }) => date.startsWith("1945")),
	);
	const spans = elections.map(
		({ date }, index) =>
			(Date.parse(elections[index + 1]?.date ?? until) -
				Date.parse(date)) /
			YEAR,
	);
	const current = elections[selected];
	const total = (votes: ElectionShares["votes"]) =>
		Object.values(votes).reduce((sum, count) => sum + count, 0);
	const all = total(current.votes);

	// Read from the resting widths, so the band under the pointer holds still
	// while the ribbon opens around it.
	const point = (event: PointerEvent<HTMLDivElement>) => {
		const box = event.currentTarget.getBoundingClientRect();
		let years =
			((event.clientX - box.left) / box.width) *
			spans.reduce((sum, span) => sum + span, 0);
		const index = spans.findIndex((span) => (years -= span) <= 0);
		setSelected(index === -1 ? elections.length - 1 : index);
	};
	const step = (event: KeyboardEvent) => {
		const next = {
			ArrowLeft: selected - 1,
			ArrowRight: selected + 1,
			Home: 0,
			End: elections.length - 1,
		}[event.key];
		if (next === undefined) return;
		event.preventDefault();
		setSelected(Math.min(elections.length - 1, Math.max(0, next)));
	};

	return (
		<div className="min-w-0">
			<div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
				<p>
					<span className="block text-[64px] leading-[0.9] font-semibold tracking-tighter text-slate-900 tabular-nums sm:text-[88px]">
						{current.date.slice(0, 4)}
					</span>
					<span className="mt-2 block text-[14px] text-slate-500">
						{polled(current.date)}, {(all / 1_000_000).toFixed(1)}{" "}
						million votes
					</span>
				</p>
				<dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:flex">
					{READOUT.map(({ id, label, colour }) => (
						<div key={id} className="flex flex-col-reverse">
							<dt className="mt-1 flex items-center gap-1.5 text-[13px] text-slate-600">
								<span
									aria-hidden
									className="h-2.5 w-2.5 rounded-full"
									style={{ background: colour }}
								/>
								{label}
							</dt>
							<dd className="min-w-16 text-[22px] leading-none font-semibold text-slate-900 tabular-nums">
								{((100 * current.votes[id]) / all).toFixed(1)}%
							</dd>
						</div>
					))}
				</dl>
			</div>
			<div
				role="slider"
				tabIndex={0}
				aria-label="General election"
				aria-valuemin={0}
				aria-valuemax={elections.length - 1}
				aria-valuenow={selected}
				aria-valuetext={polled(current.date)}
				onPointerMove={point}
				onPointerDown={point}
				onKeyDown={step}
				className="mt-6 flex h-[260px] cursor-ew-resize touch-pan-y gap-px rounded-md select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-600 sm:h-[320px]"
			>
				{elections.map(({ date, votes }, index) => {
					const open = index === selected;
					return (
						<div
							key={date}
							className="flex min-w-0 flex-col transition-[flex-grow] duration-300 ease-out first:rounded-l-md last:rounded-r-md motion-reduce:transition-none"
							style={{
								flexBasis: 0,
								flexGrow: open
									? Math.max(OPEN_YEARS, spans[index])
									: spans[index],
							}}
						>
							{GROUPS.map(({ id, colour }) => (
								<span
									key={id}
									className={`block transition-opacity duration-300 ${open ? "" : "opacity-65"}`}
									style={{
										background: colour,
										height: `${(100 * votes[id]) / total(votes)}%`,
									}}
								/>
							))}
						</div>
					);
				})}
			</div>
			<div aria-hidden className="mt-2 flex h-5 gap-px">
				{elections.map(({ date }, index) => {
					const year = date.slice(0, 4);
					const open = index === selected;
					const near = elections.some(
						(other, at) =>
							at === selected &&
							at !== index &&
							Math.abs(
								Number(other.date.slice(0, 4)) - Number(year),
							) < 6,
					);
					return (
						<span
							key={date}
							className="flex min-w-0 overflow-visible text-[12.5px] last:justify-end whitespace-nowrap tabular-nums transition-[flex-grow] duration-300 ease-out motion-reduce:transition-none"
							style={{
								flexBasis: 0,
								flexGrow: open
									? Math.max(OPEN_YEARS, spans[index])
									: spans[index],
							}}
						>
							{open ? (
								<span className="font-medium text-slate-900">
									{year}
								</span>
							) : (
								MARKED.has(year) &&
								!near && (
									<span
										className={`text-slate-500 ${year === "2010" ? "max-sm:hidden" : ""}`}
									>
										{year}
									</span>
								)
							)}
						</span>
					);
				})}
			</div>
		</div>
	);
}
