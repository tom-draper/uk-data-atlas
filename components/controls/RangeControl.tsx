"use client";

import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { tickClass } from "@components/charts/CompareMarker";
import { useIsDark } from "@/lib/context/ThemeContext";
import { useLegendMarker } from "@/lib/context/LegendMarkerContext";

/** The closest the handles come, and an arrow key's step, of the full range. */
const MIN_GAP = 0.05;
const KEY_STEP = 0.02;

export interface RangeControlProps {
	min: number;
	max: number;
	currentMin: number;
	currentMax: number;
	/** Drawn from the lowest value on the left to the highest on the right. */
	gradient: string;
	/** Spaced evenly under the bar, lowest first. */
	labels: string[];
	opacity?: number;
	onRangeInput: (min: number, max: number) => void;
	onRangeChangeEnd: () => void;
}

const clamp = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

/** The map's colours as a bar, with handles that move the ends of the range. */
export function RangeControl({
	min,
	max,
	currentMin,
	currentMax,
	gradient,
	labels,
	opacity = 1,
	onRangeInput,
	onRangeChangeEnd,
}: RangeControlProps) {
	const barRef = useRef<HTMLDivElement>(null);
	const isDark = useIsDark();
	const marker = useLegendMarker();
	// The colours and labels run between the current limits, not the full range.
	const markerShare =
		marker &&
		clamp((marker.value - currentMin) / (currentMax - currentMin), 0, 1);

	const handles = [
		{
			label: "Minimum value",
			value: currentMin,
			move: (value: number) =>
				onRangeInput(
					clamp(value, min, currentMax - (max - min) * MIN_GAP),
					currentMax,
				),
		},
		{
			label: "Maximum value",
			value: currentMax,
			move: (value: number) =>
				onRangeInput(
					currentMin,
					clamp(value, currentMin + (max - min) * MIN_GAP, max),
				),
		},
	];
	const valueAt = (event: PointerEvent) => {
		const { left, width } = barRef.current!.getBoundingClientRect();
		return min + clamp((event.clientX - left) / width, 0, 1) * (max - min);
	};
	const step = (event: KeyboardEvent) =>
		({ ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 })[
			event.key
		];

	return (
		<div className="group/range select-none">
			{/* Kept when nothing is marked, so the legend holds its height. */}
			<div className="relative h-5 text-xs">
				{marker && (
					<span
						className="absolute bottom-1 whitespace-nowrap"
						style={{
							left: `${markerShare! * 100}%`,
							transform: `translateX(-${markerShare! * 100}%)`,
						}}
					>
						{marker.name}{" "}
						<strong className="font-semibold tabular-nums">
							{marker.text}
						</strong>
					</span>
				)}
			</div>
			<div ref={barRef} className="relative h-3">
				<div
					className="absolute inset-0 rounded-[4px]"
					style={{ background: gradient, opacity }}
				/>
				{marker && (
					<div
						aria-hidden
						data-legend-marker=""
						className={`absolute -inset-y-[5px] z-20 w-[3px] -translate-x-1/2 rounded-full pointer-events-none ${tickClass(isDark)}`}
						style={{ left: `${markerShare! * 100}%` }}
					/>
				)}
				{handles.map(({ label, value, move }) => (
					<div
						key={label}
						role="slider"
						aria-label={label}
						aria-valuemin={min}
						aria-valuemax={max}
						aria-valuenow={value}
						tabIndex={0}
						className="absolute top-1/2 z-10 grid h-7 w-6 -translate-1/2 cursor-ew-resize touch-none place-items-center opacity-0 transition-opacity group-hover/range:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
						style={{
							left: `${((value - min) / (max - min)) * 100}%`,
						}}
						onPointerDown={(event) => {
							event.preventDefault();
							event.currentTarget.setPointerCapture(
								event.pointerId,
							);
						}}
						onPointerMove={(event) => {
							if (
								event.currentTarget.hasPointerCapture(
									event.pointerId,
								)
							)
								move(valueAt(event));
						}}
						onLostPointerCapture={onRangeChangeEnd}
						onKeyDown={(event) => {
							const direction = step(event);
							if (!direction) return;
							event.preventDefault();
							move(value + direction * (max - min) * KEY_STEP);
						}}
						onKeyUp={(event) => {
							if (step(event)) onRangeChangeEnd();
						}}
					>
						<span className="size-3.5 rounded-full border border-slate-900/25 bg-white shadow-md" />
					</div>
				))}
			</div>
			<div
				className={`mt-2 flex justify-between text-xs tabular-nums ${isDark ? "text-gray-400" : "text-slate-600"}`}
			>
				{labels.map((label, index) => (
					<span key={index}>{label}</span>
				))}
			</div>
		</div>
	);
}
