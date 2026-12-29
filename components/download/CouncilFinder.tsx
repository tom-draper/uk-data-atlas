"use client";

import { useState } from "react";
import ShowSql from "@/components/download/ShowSql";
import { paperCard } from "@/lib/docs/theme";
import {
	FILTERS,
	GOALS,
	finderSql,
	passes,
	valueOf,
	type FilterId,
	type FinderCouncil,
	type Limits,
} from "@/lib/download/finder";
import { ZOOM_LEVELS } from "@/lib/download/zoomShapes";

const OUTLINE = ZOOM_LEVELS[0].areas.map(({ d }) => d).join("");
const BINS = 28;

/** Greater London, drawn larger over the North Sea. */
const LONDON = { x: 247, y: 230, reach: 42, scale: 3.6, at: [345, -330] };

/** The slider's ends, cut at the ends so one outlier can't flatten them. */
const rangeOf = (councils: readonly FinderCouncil[], id: FilterId) => {
	const { step } = FILTERS[id];
	const values = councils
		.map((council) => valueOf(council, id))
		.filter((value) => value !== null)
		.sort((a, b) => a - b);
	const low = Math.floor(values[0] / step) * step;
	const high =
		Math.ceil(values[Math.floor(values.length * 0.985)] / step) * step;
	return { low, high, values };
};

function FilterSlider({
	id,
	limit,
	councils,
	onChange,
}: {
	id: FilterId;
	limit: number;
	councils: readonly FinderCouncil[];
	onChange: (limit: number) => void;
}) {
	const { label, when, keep, step, format } = FILTERS[id];
	const { low, high, values } = rangeOf(councils, id);
	const bins = new Array<number>(BINS).fill(0);
	for (const value of values)
		bins[
			Math.min(
				BINS - 1,
				Math.floor(((value - low) / (high - low)) * BINS),
			)
		]++;
	const tallest = Math.max(...bins);
	return (
		<label className="block">
			<span className="flex items-baseline justify-between gap-3">
				<span className="text-[14px] font-medium text-slate-800">
					{label}
				</span>
				<span className="shrink-0 text-[14px] font-medium text-emerald-700 tabular-nums">
					{keep === "above" ? "at least" : "up to"} {format(limit)}
				</span>
			</span>
			<span aria-hidden className="mt-2 flex h-8 items-end gap-[2px]">
				{bins.map((count, bin) => {
					const middle = low + ((bin + 0.5) / BINS) * (high - low);
					const kept =
						keep === "above" ? middle >= limit : middle <= limit;
					return (
						<span
							key={bin}
							className={`flex-1 rounded-t-[1.5px] transition-colors ${kept ? "bg-emerald-600/60" : "bg-slate-900/[0.12]"}`}
							style={{
								height: `${count === 0 ? 0 : Math.max(6, (100 * count) / tallest)}%`,
							}}
						/>
					);
				})}
			</span>
			<input
				type="range"
				min={low}
				max={high}
				step={step}
				value={limit}
				aria-valuetext={`${keep === "above" ? "at least" : "up to"} ${format(limit)}`}
				onChange={(event) => onChange(Number(event.target.value))}
				className="-mt-2 block h-5 w-full cursor-pointer appearance-none bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-emerald-600 [&::-moz-range-track]:h-px [&::-moz-range-track]:bg-slate-900/20 [&::-webkit-slider-runnable-track]:h-px [&::-webkit-slider-runnable-track]:bg-slate-900/20 [&::-webkit-slider-thumb]:-mt-2 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-emerald-600 [&::-webkit-slider-thumb]:shadow"
			/>
			<span className="block text-[12px] text-slate-500">{when}</span>
		</label>
	);
}

/** Every council in England as a dot, thinned out by the reader's filters. */
export default function CouncilFinder({
	councils,
}: {
	councils: readonly FinderCouncil[];
}) {
	const [goalId, setGoalId] = useState(GOALS[0].id);
	const [limits, setLimits] = useState<Limits>(GOALS[0].limits);
	const [hovered, setHovered] = useState<string | null>(null);

	const kept = new Set(
		councils
			.filter((council) => passes(council, limits))
			.map(({ code }) => code),
	);
	const shortlist = councils.filter(({ code }) => kept.has(code));
	const pointed = councils.find(({ code }) => code === hovered);
	const inLondon = ({ x, y }: FinderCouncil) =>
		Math.hypot(x - LONDON.x, y - LONDON.y) < LONDON.reach;
	const place = (council: FinderCouncil) =>
		inLondon(council)
			? [
					LONDON.at[0] + (council.x - LONDON.x) * LONDON.scale,
					LONDON.at[1] + (council.y - LONDON.y) * LONDON.scale,
				]
			: [council.x, council.y];

	return (
		<div className="min-w-0">
			<div
				role="group"
				aria-label="What are you looking for?"
				className="flex flex-wrap gap-2"
			>
				{GOALS.map((goal) => (
					<button
						key={goal.id}
						type="button"
						aria-pressed={goal.id === goalId}
						onClick={() => {
							setGoalId(goal.id);
							setLimits(goal.limits);
						}}
						className={`cursor-pointer rounded-full border px-4 py-2 text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
							goal.id === goalId
								? "border-emerald-700/40 bg-emerald-50 text-emerald-800"
								: "border-slate-900/10 bg-white/50 text-slate-600 hover:bg-white/90 hover:text-slate-900"
						}`}
					>
						{goal.label}
					</button>
				))}
			</div>
			<div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-12">
				<div className="relative">
					<svg
						role="img"
						aria-label={`Map of England. ${shortlist.length} of ${councils.length} councils pass the filters.`}
						viewBox="-470 -510 990 1020"
						className="mx-auto block max-h-[620px] w-full"
					>
						<path d={OUTLINE} className="fill-slate-900/[0.055]" />
						<circle
							cx={LONDON.x}
							cy={LONDON.y}
							r={LONDON.reach}
							className="fill-none stroke-slate-400"
							strokeWidth={1.5}
						/>
						<line
							x1={LONDON.x + 8}
							y1={LONDON.y - LONDON.reach}
							x2={LONDON.at[0] - 10}
							y2={LONDON.at[1] + LONDON.reach * LONDON.scale}
							className="stroke-slate-400"
							strokeWidth={1.5}
							strokeDasharray="5 5"
						/>
						<circle
							cx={LONDON.at[0]}
							cy={LONDON.at[1]}
							r={LONDON.reach * LONDON.scale}
							className="fill-slate-900/[0.055] stroke-slate-400"
							strokeWidth={1.5}
						/>
						<text
							x={LONDON.at[0]}
							y={LONDON.at[1] - LONDON.reach * LONDON.scale - 12}
							textAnchor="middle"
							className="fill-slate-500 text-[21px]"
						>
							London
						</text>
						{councils.map((council) => {
							const [x, y] = place(council);
							const passed = kept.has(council.code);
							return (
								<circle
									key={council.code}
									cx={x}
									cy={y}
									r={passed ? 11 : 4.5}
									onPointerEnter={() =>
										setHovered(council.code)
									}
									onPointerLeave={() => setHovered(null)}
									className={`transition-[r,fill,fill-opacity] duration-500 motion-reduce:transition-none ${
										passed
											? "fill-emerald-600"
											: "fill-slate-500/50"
									}`}
								/>
							);
						})}
						{pointed && (
							<g className="pointer-events-none">
								<circle
									cx={place(pointed)[0]}
									cy={place(pointed)[1]}
									r={17}
									className="fill-none stroke-slate-900"
									strokeWidth={2.5}
								/>
								<text
									x={place(pointed)[0]}
									y={place(pointed)[1] - 26}
									textAnchor={
										place(pointed)[0] > 330
											? "end"
											: "middle"
									}
									strokeWidth={7}
									paintOrder="stroke"
									className="fill-slate-900 stroke-white text-[24px] font-medium"
								>
									{pointed.name}
								</text>
							</g>
						)}
					</svg>
				</div>
				<div className="min-w-0">
					<div className="grid gap-5">
						{limits.map(([id, limit]) => (
							<FilterSlider
								key={id}
								id={id}
								limit={limit}
								councils={councils}
								onChange={(next) =>
									setLimits(
										limits.map((entry) =>
											entry[0] === id
												? [id, next]
												: entry,
										),
									)
								}
							/>
						))}
					</div>
					<div className="mt-6 rounded-lg p-4" style={paperCard}>
						<p
							className="flex items-baseline gap-2.5"
							aria-live="polite"
						>
							<span className="text-[34px] leading-none font-semibold tracking-tight text-emerald-700 tabular-nums">
								{shortlist.length}
							</span>
							<span className="text-[14px] text-slate-600">
								of {councils.length} councils left
							</span>
						</p>
						<ul className="docs-scroll mt-3 flex h-[92px] flex-wrap content-start gap-1.5 overflow-y-auto">
							{shortlist.map(({ code, name }) => (
								<li
									key={code}
									onPointerEnter={() => setHovered(code)}
									onPointerLeave={() => setHovered(null)}
									className="h-fit rounded-md bg-emerald-600/10 px-2 py-1 text-[13px] text-emerald-900"
								>
									{name}
								</li>
							))}
							{shortlist.length === 0 && (
								<li className="text-[14px] text-slate-500">
									Nowhere passes all of these. Try loosening
									one.
								</li>
							)}
						</ul>
					</div>
				</div>
			</div>
			<ShowSql sql={finderSql(limits)} />
		</div>
	);
}
