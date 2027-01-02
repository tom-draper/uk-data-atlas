"use client";

import { useEffect, useRef, useState } from "react";
import {
	PAY_PERCENTILES,
	payAt,
	payPlace,
	payPoints,
	type Workers,
} from "@uk-data-atlas/datasets/standing";
import { pounds } from "@/lib/standing/words";
import { GUESS_COLOUR, YOU_COLOUR } from "./style";

const HEIGHT = 280;
const MARGIN = { top: 30, right: 12, bottom: 34, left: 46 };
/** The width drawn until the plot has been measured. */
const FIRST_WIDTH = 900;
const TOP = 100_000;
const TICKS = [0, 20_000, 40_000, 60_000, 80_000, TOP];
const LOWEST = PAY_PERCENTILES[0]!;
const HIGHEST = PAY_PERCENTILES.at(-1)!;
/** How close two markers can be before only the reader's own is labelled. */
const CROWDED = 84;

/** Rounded so the server and the browser write the same coordinates. */
const px = (value: number) => Math.round(value * 10) / 10;
const clamp = (value: number, from: number, to: number) =>
	Math.max(from, Math.min(to, value));

/** Everyone's pay in order, with the reader and their guess along it. */
export default function PayCurve({
	pay,
	workers,
	guess,
}: {
	pay: number;
	workers: Workers;
	guess?: number;
}) {
	const frame = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(FIRST_WIDTH);
	const [hovered, setHovered] = useState<number>();

	useEffect(() => {
		const observer = new ResizeObserver(([entry]) => {
			if (entry) setWidth(Math.round(entry.contentRect.width));
		});
		observer.observe(frame.current!);
		return () => observer.disconnect();
	}, []);

	const span = width - MARGIN.left - MARGIN.right;
	const floor = HEIGHT - MARGIN.bottom;
	const left = (place: number) => px(MARGIN.left + (span * place) / 100);
	const top = (amount: number) =>
		px(floor - ((floor - MARGIN.top) * Math.min(amount, TOP)) / TOP);

	const curve = payPoints(workers)
		.map((amount, i) => `${left(PAY_PERCENTILES[i]!)},${top(amount)}`)
		.join("L");

	const { from, to, estimate } = payPlace(pay, workers);
	const you = { x: left(estimate ?? (from + to) / 2), y: top(pay) };
	const youLeans = you.x > width / 2 ? "end" : "start";
	const guessed = guess !== undefined && {
		x: left(guess),
		y: top(payAt(guess, workers)),
	};

	return (
		<div
			ref={frame}
			className="relative"
			style={{ height: HEIGHT }}
			onPointerMove={({ clientX }) => {
				const box = frame.current!.getBoundingClientRect();
				const place = ((clientX - box.left - MARGIN.left) / span) * 100;
				setHovered(clamp(Math.round(place), LOWEST, HIGHEST));
			}}
			onPointerLeave={() => setHovered(undefined)}
		>
			<svg
				role="img"
				aria-label={`Pay from the lowest to the highest, with ${pounds(pay)} marked`}
				viewBox={`0 0 ${width} ${HEIGHT}`}
				className="block h-full w-full overflow-visible fill-slate-500 text-[12px]"
			>
				{TICKS.map((tick) => (
					<g key={tick}>
						<line
							x1={MARGIN.left}
							x2={width - MARGIN.right}
							y1={top(tick)}
							y2={top(tick)}
							className="stroke-slate-900/8"
						/>
						<text
							x={MARGIN.left - 9}
							y={top(tick) + 4}
							textAnchor="end"
						>
							{tick === 0 ? "£0" : `£${tick / 1000}k`}
						</text>
					</g>
				))}
				<path
					d={`M${curve}L${left(HIGHEST)},${floor}L${left(LOWEST)},${floor}Z`}
					className="fill-slate-900/5"
				/>
				<path
					d={`M${curve}`}
					fill="none"
					strokeWidth={2}
					strokeLinejoin="round"
					className="stroke-slate-500"
				/>
				{guessed && (
					<g>
						<line
							x1={guessed.x}
							x2={guessed.x}
							y1={guessed.y}
							y2={floor}
							stroke={GUESS_COLOUR}
							strokeWidth={2}
							strokeDasharray="3 4"
						/>
						<circle
							cx={guessed.x}
							cy={guessed.y}
							r={6}
							fill={GUESS_COLOUR}
							strokeWidth={2}
							className="stroke-white"
						/>
						{Math.abs(guessed.x - you.x) > CROWDED && (
							<text
								x={guessed.x}
								y={guessed.y - 14}
								textAnchor="middle"
								className="fill-slate-900 text-[13px] font-semibold"
							>
								Your guess
							</text>
						)}
					</g>
				)}
				<line
					x1={you.x}
					x2={you.x}
					y1={you.y}
					y2={floor}
					stroke={YOU_COLOUR}
					strokeWidth={2}
				/>
				<circle
					cx={you.x}
					cy={you.y}
					r={8}
					fill={YOU_COLOUR}
					strokeWidth={2}
					className="stroke-white"
				/>
				<text
					x={you.x + (youLeans === "end" ? -14 : 14)}
					y={you.y - 8}
					textAnchor={youLeans}
					className="fill-slate-900 text-[13px] font-semibold"
				>
					You, {pounds(pay)}
				</text>
				{hovered !== undefined && (
					<circle
						cx={left(hovered)}
						cy={top(payAt(hovered, workers))}
						r={5}
						strokeWidth={2}
						className="fill-white stroke-slate-900"
					/>
				)}
				<text x={MARGIN.left} y={HEIGHT - 10}>
					Lowest paid
				</text>
				<text x={left(50)} y={HEIGHT - 10} textAnchor="middle">
					Middle
				</text>
				<text x={width - MARGIN.right} y={HEIGHT - 10} textAnchor="end">
					Highest paid
				</text>
			</svg>
			{hovered !== undefined && (
				<p
					className="pointer-events-none absolute z-10 w-[190px] -translate-x-1/2 rounded-lg border border-slate-900/10 bg-white/90 px-3 py-2 text-center text-[13px] text-slate-700 shadow-md backdrop-blur-md"
					style={{
						left: clamp(left(hovered), 95, width - 95),
						top: Math.min(
							floor - 64,
							top(payAt(hovered, workers)) + 14,
						),
					}}
				>
					{hovered} in 100 earn less than{" "}
					<span className="font-semibold text-slate-900">
						{pounds(
							Math.round(payAt(hovered, workers) / 100) * 100,
						)}
					</span>
				</p>
			)}
		</div>
	);
}
