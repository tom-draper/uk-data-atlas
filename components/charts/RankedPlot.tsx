"use client";

import { type KeyboardEvent, type PointerEvent, useId, useState } from "react";
import { RankedFill } from "@/components/charts/RankedShape";
import { useDrawOnView } from "@/components/charts/useDrawOnView";
import { chartFigure } from "@/lib/charts/lineChart";
import {
	markedItems,
	type RankedChartData,
	rankedPath,
	rankedTop,
} from "@/lib/charts/rankedChart";

/**
 * Every place as a bar, the highest first: point at or slide along it to read
 * any of them, use the arrow keys, or choose one by name to keep it marked.
 */
export function RankedPlot({
	chart,
	className,
}: {
	chart: RankedChartData;
	/** Its height and the space above it. */
	className: string;
}) {
	const { ref, waiting } = useDrawOnView();
	const [pointed, setPointed] = useState<number | null>(null);
	const [chosen, setChosen] = useState<number | null>(null);
	const id = useId();

	const { items, average, ticks, itemLabel } = chart;
	const end = items.length - 1;
	const reading = pointed ?? chosen;
	const item = reading === null ? null : items[reading]!;
	const [highest, lowest] = markedItems(chart);
	const figure = (value: number) => chartFigure(value, chart);
	const tick = (value: number) => chartFigure(value, { ...chart, digits: 0 });
	const across = (index: number) => ((index + 0.5) / items.length) * 100;
	const rank = (index: number) =>
		`${(index + 1).toLocaleString("en-GB")} of ${items.length.toLocaleString("en-GB")}`;

	const point = ({ clientX }: PointerEvent) => {
		const { left, width } = ref.current!.getBoundingClientRect();
		const index = Math.floor(((clientX - left) / width) * items.length);
		setPointed(Math.min(end, Math.max(0, index)));
	};
	const onKeyDown = (key: KeyboardEvent) => {
		if (key.key === "Escape") {
			setPointed(null);
			setChosen(null);
		}
		const to = {
			ArrowLeft: (reading ?? 1) - 1,
			ArrowRight: (reading ?? -1) + 1,
			PageUp: (reading ?? 0) - 10,
			PageDown: (reading ?? 0) + 10,
			Home: 0,
			End: end,
		}[key.key];
		if (to === undefined) return;
		key.preventDefault();
		setPointed(Math.min(end, Math.max(0, to)));
	};

	return (
		<>
			<label className="mt-3 flex w-fit items-center gap-2 text-[14px] text-slate-600">
				Find a {itemLabel.toLowerCase()}
				<select
					className="w-52 rounded-md border border-slate-900/15 bg-white/60 px-2 py-1.5 text-[14px] text-slate-900"
					value={chosen ?? ""}
					onChange={({ target }) => {
						setPointed(null);
						setChosen(
							target.value === "" ? null : Number(target.value),
						);
					}}
				>
					<option value="">Choose</option>
					{items
						.map(({ name }, index) => ({ name, index }))
						.sort((a, b) => a.name.localeCompare(b.name, "en-GB"))
						.map(({ name, index }) => (
							<option key={name} value={index}>
								{name}
							</option>
						))}
				</select>
			</label>
			<div
				ref={ref}
				className={`relative ml-9 touch-pan-y rounded-sm outline-offset-8 select-none ${className}`}
				role="slider"
				tabIndex={0}
				aria-label={`${chart.title}, by ${itemLabel.toLowerCase()}`}
				aria-valuemin={1}
				aria-valuemax={items.length}
				aria-valuenow={(reading ?? 0) + 1}
				aria-valuetext={`${items[reading ?? 0]!.name}: ${figure(items[reading ?? 0]!.value)}, ${rank(reading ?? 0)}`}
				onKeyDown={onKeyDown}
				onBlur={() => setPointed(null)}
			>
				{ticks.map((value) => (
					<div
						key={value}
						className="absolute inset-x-0 border-t border-slate-900/[0.08]"
						style={{ top: `${rankedTop(chart, value)}%` }}
					>
						<span className="absolute right-full -translate-y-1/2 pr-2 text-[12px] text-slate-500 tabular-nums">
							{tick(value)}
						</span>
					</div>
				))}
				<div
					className={`pointer-events-none absolute inset-0 ${waiting ? "chart-waiting" : "chart-draw"}`}
				>
					<svg
						viewBox="0 0 100 100"
						preserveAspectRatio="none"
						className={`h-full w-full transition-opacity ${item ? "opacity-45" : ""}`}
						aria-hidden
					>
						<RankedFill id={id} chart={chart} />
						<path d={rankedPath(chart)} fill={`url(#${id})`} />
					</svg>
				</div>
				<div
					className={`pointer-events-none absolute inset-0 text-[13px] leading-tight text-slate-600 ${waiting ? "opacity-0" : "chart-arrive"}`}
				>
					<div
						className="absolute inset-x-0 border-t border-dashed border-slate-600"
						style={{ top: `${rankedTop(chart, average.value)}%` }}
					>
						<span
							className={`absolute right-0 bottom-full pb-1 transition-opacity ${item ? "opacity-40" : ""}`}
						>
							{average.name}{" "}
							<strong className="text-[15px] font-semibold text-slate-900 tabular-nums">
								{figure(average.value)}
							</strong>
						</span>
					</div>
				</div>
				{item && (
					<div className="pointer-events-none absolute inset-0 z-10">
						<i
							className="absolute bottom-0 w-[3px] -translate-x-1/2 rounded-t-sm bg-slate-900"
							style={{
								left: `${across(reading!)}%`,
								top: `${rankedTop(chart, item.value)}%`,
							}}
						/>
						<div
							data-reading
							className="absolute mb-2 rounded-md bg-slate-900 px-3 py-1.5 text-[13px] leading-snug whitespace-nowrap text-white tabular-nums shadow-lg"
							style={{
								left: `${across(reading!)}%`,
								bottom: `${100 - rankedTop(chart, item.value)}%`,
								// Leans inwards near the ends, to stay on the chart.
								transform: `translateX(-${across(reading!)}%)`,
							}}
						>
							<span className="block text-[12px] text-slate-300">
								{rank(reading!)}
							</span>
							{item.name}{" "}
							<strong className="ml-1 text-[15px] font-semibold">
								{figure(item.value)}
							</strong>
						</div>
					</div>
				)}
				<div
					className="absolute inset-x-0 -top-8 bottom-0 z-20 cursor-crosshair"
					onPointerDown={point}
					onPointerMove={point}
					onPointerCancel={() => setPointed(null)}
					onPointerLeave={({ pointerType }) => {
						if (pointerType === "mouse") setPointed(null);
					}}
				/>
			</div>
			<div
				aria-hidden
				className="mt-2.5 ml-9 flex justify-between text-[13px] leading-snug text-slate-600"
			>
				{[highest!, lowest!].map(({ name, value, index }) => (
					<span key={name} className="last:text-right">
						<span className="block text-[12px] text-slate-500">
							{index === 0 ? "Highest" : "Lowest"}
						</span>
						{name}{" "}
						<strong className="text-[15px] font-semibold text-slate-900 tabular-nums">
							{figure(value)}
						</strong>
					</span>
				))}
			</div>
		</>
	);
}
