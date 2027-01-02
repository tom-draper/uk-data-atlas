"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
	strengthOf,
	ticksBetween,
	toScale,
	type Point,
	type Relationship,
} from "@/lib/relationships/relate";
import {
	figureOf,
	measureOf,
	type MeasureId,
} from "@/lib/relationships/measures";
import { PICK_COLOUR, REGION_COLOUR } from "./style";

const MARGIN = { top: 24, right: 10, bottom: 42, left: 50 };
/** The width drawn until the plot has been measured. */
const FIRST_WIDTH = 960;
const NARROW = 560;
/** How close to a dot the pointer has to be, in pixels. */
const REACH = 30;
const TOOLTIP_WIDTH = 232;
/** The least room between two labels along the bottom. */
const TICK_GAP = 44;

/** Rounded so the server and the browser write the same coordinates. */
const px = (value: number) => Math.round(value * 10) / 10;

type Dot = Point & { cx: number; cy: number };

const clamp = (value: number, [from, to]: readonly [number, number]) =>
	Math.max(from, Math.min(to, value));

/** The range of some figures with a little room at each end. */
function rangeOf(values: readonly number[]): [number, number] {
	const from = Math.min(...values);
	const to = Math.max(...values);
	const room = (to - from) * 0.04 || 1;
	return [from - room, to + room];
}

function layOut(
	{ points, lineAt, slope }: Relationship,
	x: MeasureId,
	y: MeasureId,
	width: number,
	height: number,
) {
	const xRange = rangeOf(points.map((point) => point.x));
	const yRange = rangeOf(points.map((point) => point.y));
	const inner = {
		width: width - MARGIN.left - MARGIN.right,
		height: height - MARGIN.top - MARGIN.bottom,
	};
	const left = (value: number) =>
		px(
			MARGIN.left +
				((value - xRange[0]) / (xRange[1] - xRange[0])) * inner.width,
		);
	const top = (value: number) =>
		px(
			height -
				MARGIN.bottom -
				((value - yRange[0]) / (yRange[1] - yRange[0])) * inner.height,
		);
	const xMeasure = measureOf(x);
	const yMeasure = measureOf(y);

	const xTicks: { at: number; label: string }[] = [];
	for (const tick of ticksBetween(xMeasure, ...xRange)) {
		const at = left(toScale(xMeasure, tick));
		if (at - (xTicks.at(-1)?.at ?? -Infinity) >= TICK_GAP)
			xTicks.push({ at, label: xMeasure.tick(tick) });
	}

	// The line stops where it would leave the plot.
	const ends = xRange.map((end) => {
		const y = clamp(lineAt(end), yRange);
		const x = slope === 0 ? end : end + (y - lineAt(end)) / slope;
		return { x: left(x), y: top(y) };
	});

	return {
		dots: points.map((point): Dot => ({
			...point,
			cx: left(point.x),
			cy: top(point.y),
		})),
		xTicks,
		yTicks: ticksBetween(yMeasure, ...yRange).map((tick) => ({
			at: top(toScale(yMeasure, tick)),
			label: yMeasure.tick(tick),
		})),
		line: { from: ends[0]!, to: ends[1]! },
	};
}

/** Each council as a dot, with one region and one council picked out. */
export default function ScatterPlot({
	relationship,
	x,
	y,
	region,
	picked,
	regionNames,
	onPick,
}: {
	relationship: Relationship;
	x: MeasureId;
	y: MeasureId;
	region?: string;
	picked?: string;
	regionNames: Readonly<Record<string, string>>;
	onPick: (council: string | undefined) => void;
}) {
	const frame = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(FIRST_WIDTH);
	const [hovered, setHovered] = useState<string>();
	const height = width < NARROW ? 330 : 440;

	useEffect(() => {
		const observer = new ResizeObserver(([entry]) => {
			if (entry) setWidth(Math.round(entry.contentRect.width));
		});
		observer.observe(frame.current!);
		return () => observer.disconnect();
	}, []);

	const xMeasure = measureOf(x);
	const yMeasure = measureOf(y);
	const { dots, xTicks, yTicks, line } = useMemo(
		() => layOut(relationship, x, y, width, height),
		[relationship, x, y, width, height],
	);
	const marks = useMemo(() => {
		const inRegion = (dot: Dot) => dot.council[2] === region;
		const circle = (dot: Dot) => (
			<circle
				key={dot.council[0]}
				cx={dot.cx}
				cy={dot.cy}
				r={inRegion(dot) ? 5 : 4}
			/>
		);
		return (
			<>
				<g className="fill-slate-500/35">
					{dots.filter((dot) => !inRegion(dot)).map(circle)}
				</g>
				<g
					fill={REGION_COLOUR}
					strokeWidth={1.5}
					className="stroke-white"
				>
					{dots.filter(inRegion).map(circle)}
				</g>
			</>
		);
	}, [dots, region]);

	const nearest = (event: PointerEvent | React.MouseEvent) => {
		const box = frame.current!.getBoundingClientRect();
		let found: Dot | undefined;
		let reach = REACH ** 2;
		for (const dot of dots) {
			const distance =
				(dot.cx - (event.clientX - box.left)) ** 2 +
				(dot.cy - (event.clientY - box.top)) ** 2;
			if (distance < reach) {
				reach = distance;
				found = dot;
			}
		}
		return found?.council[0];
	};

	const pickedDot = dots.find(({ council }) => council[0] === picked);
	const hoveredDot = dots.find(({ council }) => council[0] === hovered);
	const labelLeft = pickedDot && pickedDot.cx > width - 170;

	return (
		<div
			ref={frame}
			className="relative cursor-pointer select-none"
			style={{ height }}
			onPointerMove={(event) => {
				if (event.pointerType !== "touch") setHovered(nearest(event));
			}}
			onPointerLeave={() => setHovered(undefined)}
			onClick={(event) => onPick(nearest(event))}
		>
			<svg
				role="img"
				aria-label={`${yMeasure.label} against ${xMeasure.label} for ${dots.length} councils`}
				viewBox={`0 0 ${width} ${height}`}
				className="block h-full w-full overflow-visible fill-slate-500 text-[12px]"
			>
				{yTicks.map(({ at, label }) => (
					<g key={label}>
						<line
							x1={MARGIN.left}
							x2={width - MARGIN.right}
							y1={at}
							y2={at}
							className="stroke-slate-900/8"
						/>
						<text x={MARGIN.left - 9} y={at + 4} textAnchor="end">
							{label}
						</text>
					</g>
				))}
				{xTicks.map(({ at, label }) => (
					<text
						key={label}
						x={at}
						y={height - MARGIN.bottom + 19}
						textAnchor="middle"
					>
						{label}
					</text>
				))}
				<text x={0} y={11} className="fill-slate-700 font-medium">
					{yMeasure.label}, {yMeasure.year}
				</text>
				<text
					x={width - MARGIN.right}
					y={height - 3}
					textAnchor="end"
					className="fill-slate-700 font-medium"
				>
					{xMeasure.label}, {xMeasure.year}
				</text>
				{marks}
				{strengthOf(relationship.correlation) !== "none" && (
					<line
						x1={line.from.x}
						y1={line.from.y}
						x2={line.to.x}
						y2={line.to.y}
						strokeWidth={2}
						strokeLinecap="round"
						className="stroke-slate-900/55"
					/>
				)}
				{pickedDot && (
					<g>
						<circle
							cx={pickedDot.cx}
							cy={pickedDot.cy}
							r={7.5}
							fill={PICK_COLOUR}
							strokeWidth={2}
							className="stroke-white"
						/>
						<text
							x={pickedDot.cx + (labelLeft ? -13 : 13)}
							y={pickedDot.cy + 4.5}
							textAnchor={labelLeft ? "end" : "start"}
							strokeWidth={4}
							className="fill-slate-900 stroke-white text-[13px] font-semibold [paint-order:stroke]"
						>
							{pickedDot.council[1]}
						</text>
					</g>
				)}
				{hoveredDot && (
					<circle
						cx={hoveredDot.cx}
						cy={hoveredDot.cy}
						r={8}
						fill="none"
						strokeWidth={2}
						className="stroke-slate-900"
					/>
				)}
			</svg>
			{hoveredDot && (
				<div
					className="pointer-events-none absolute z-10 rounded-lg border border-slate-900/10 bg-white/90 px-3 py-2 text-[13px] text-slate-900 shadow-md backdrop-blur-md"
					style={{
						width: TOOLTIP_WIDTH,
						left: Math.max(
							0,
							hoveredDot.cx + TOOLTIP_WIDTH + 16 > width
								? hoveredDot.cx - TOOLTIP_WIDTH - 14
								: hoveredDot.cx + 14,
						),
						top: clamp(hoveredDot.cy - 44, [0, height - 96]),
					}}
				>
					<p className="font-semibold">{hoveredDot.council[1]}</p>
					<p className="text-[12px] text-slate-500">
						{regionNames[hoveredDot.council[2]]}
					</p>
					{([y, x] as const).map((id) => {
						const measure = measureOf(id);
						return (
							<p
								key={id}
								className="mt-1 flex justify-between gap-3"
							>
								<span className="text-slate-500">
									{measure.label}
								</span>
								<span className="shrink-0 tabular-nums">
									{measure.format(
										figureOf(hoveredDot.council, id)!,
									)}
								</span>
							</p>
						);
					})}
				</div>
			)}
		</div>
	);
}
