"use client";

import { memo, useEffect, useRef, useState } from "react";
import { ZOOM_FIGURES } from "@/lib/download/examples";
import {
	POSTCODE_DOTS,
	ZOOM_LEVELS,
	type ZoomLevel,
} from "@/lib/download/zoomShapes";

const RUNGS = [
	{ name: "England", kind: "Country" },
	{ name: "North West", kind: "Region" },
	{ name: "Manchester", kind: "Council" },
	{ name: "Piccadilly", kind: "Ward" },
	{ name: "Manchester 055B", kind: "Neighbourhood" },
].map((rung, index) => ({
	...rung,
	population: Number(ZOOM_FIGURES.rows[index][1]),
}));

const LAST = RUNGS.length - 1;
const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** The ground in view, in metres, and its middle, between two levels. */
const viewAt = (depth: number) => {
	const from = ZOOM_LEVELS[Math.floor(Math.min(depth, LAST - 1e-6))];
	const to = ZOOM_LEVELS[Math.min(LAST, ZOOM_LEVELS.indexOf(from) + 1)];
	const part = depth - ZOOM_LEVELS.indexOf(from);
	const metres = from.metres * (to.metres / from.metres) ** part;
	// Shift with the scale rather than the depth, so the target stays in view.
	const left = (metres - to.metres) / (from.metres - to.metres);
	return {
		metres,
		centre: [0, 1].map(
			(axis) =>
				to.centre[axis] + (from.centre[axis] - to.centre[axis]) * left,
		),
	};
};

/** A level's outlines, kept apart so a zoom moves them without redrawing. */
const Outlines = memo(function Outlines({
	level,
	index,
	onOpen,
}: {
	level: ZoomLevel;
	index: number;
	onOpen: (index: number) => void;
}) {
	const last = index === LAST;
	return (
		<>
			{level.areas.map(({ name, focus, d }) => (
				<path
					key={name}
					d={d}
					vectorEffect="non-scaling-stroke"
					onClick={
						focus && !last ? () => onOpen(index + 1) : undefined
					}
					className={
						focus
							? `stroke-emerald-700 ${last ? "fill-emerald-600/10" : "cursor-pointer fill-emerald-600/45 hover:fill-emerald-600/60"}`
							: "fill-slate-900/[0.05] stroke-slate-400"
					}
					strokeWidth={focus ? 1.6 : 0.8}
				>
					<title>{name}</title>
				</path>
			))}
			{last &&
				POSTCODE_DOTS.map(([x, y]) => (
					<circle
						key={`${x} ${y}`}
						cx={x}
						cy={y}
						r={7}
						className="fill-sky-600/80"
					/>
				))}
		</>
	);
});

/** England down to one neighbourhood's postcodes, as a single zoom. */
export default function PlaceZoom() {
	const [target, setTarget] = useState(0);
	const [touched, setTouched] = useState(false);
	const frame = useRef<HTMLDivElement>(null);
	const groups = useRef<(SVGGElement | null)[]>([]);
	const depth = useRef(0);

	useEffect(() => {
		const draw = () => {
			const { metres, centre } = viewAt(depth.current);
			ZOOM_LEVELS.forEach((level, index) => {
				const group = groups.current[index];
				if (!group) return;
				const scale = level.metres / metres;
				const x = ((level.centre[0] - centre[0]) * 1000) / metres;
				const y = ((centre[1] - level.centre[1]) * 1000) / metres;
				// A level arrives as it grows to fill the frame, then thins to a
				// backdrop for the next one and goes.
				const arrived =
					index === 0 ? 1 : clamp(depth.current - index + 1);
				const past = clamp(depth.current - index);
				const gone = clamp(depth.current - index - 1);
				const opacity = arrived ** 2 * (1 - 0.75 * past) * (1 - gone);
				group.style.opacity = String(opacity);
				group.style.display = opacity < 0.01 ? "none" : "";
				group.setAttribute(
					"transform",
					`translate(${x} ${y}) scale(${scale})`,
				);
			});
		};
		const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
		const start = depth.current;
		const length = still ? 0 : 900 + 250 * Math.abs(target - start);
		let request = 0;
		let began: number | null = null;
		const tick = (now: number) => {
			began ??= now;
			const part = length === 0 ? 1 : clamp((now - began) / length);
			const eased =
				part < 0.5 ? 4 * part ** 3 : 1 - (2 - 2 * part) ** 3 / 2;
			depth.current = start + (target - start) * eased;
			draw();
			if (part < 1) request = requestAnimationFrame(tick);
		};
		request = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(request);
	}, [target]);

	// Travels down once by itself when it comes into view, until someone takes over.
	useEffect(() => {
		const element = frame.current;
		if (touched || !element) return;
		if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		let timer = 0;
		const observer = new IntersectionObserver(
			([entry]) => {
				clearInterval(timer);
				if (entry.isIntersecting)
					timer = window.setInterval(
						() => setTarget((at) => Math.min(LAST, at + 1)),
						2600,
					);
			},
			{ threshold: 0.6 },
		);
		observer.observe(element);
		return () => {
			clearInterval(timer);
			observer.disconnect();
		};
	}, [touched]);

	const open = (index: number) => {
		setTouched(true);
		setTarget(index);
	};

	return (
		<div
			ref={frame}
			className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-12"
		>
			<ol className="relative">
				{RUNGS.map(({ name, kind, population }, index) => {
					const at = index === target;
					return (
						<li key={name} style={{ paddingLeft: index * 14 }}>
							<button
								type="button"
								aria-current={at ? "step" : undefined}
								onClick={() => open(index)}
								className={`relative flex w-full cursor-pointer items-baseline justify-between gap-4 border-l-2 py-3 pr-2 pl-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
									at
										? "border-emerald-600"
										: "border-slate-900/10 hover:border-slate-900/30"
								}`}
							>
								<span className="min-w-0">
									<span
										className={`block text-[17px] leading-tight font-medium ${at ? "text-slate-900" : "text-slate-600"}`}
									>
										{name}
									</span>
									<span className="text-[13px] text-slate-500">
										{kind}
									</span>
								</span>
								<span
									className={`shrink-0 font-semibold tracking-tight tabular-nums transition-[font-size] ${at ? "text-[26px] text-emerald-700" : "text-[17px] text-slate-500"}`}
								>
									{population.toLocaleString("en-GB")}
								</span>
							</button>
						</li>
					);
				})}
			</ol>
			<figure className="min-w-0">
				<svg
					role="img"
					aria-label={`Map of ${RUNGS[target].name}`}
					viewBox="-560 -530 1120 1060"
					className="block max-h-[560px] w-full [mask-composite:intersect] [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent),linear-gradient(transparent,black_4%,black_96%,transparent)]"
				>
					{ZOOM_LEVELS.map((level, index) => (
						<g
							key={level.metres}
							ref={(element) => {
								groups.current[index] = element;
							}}
							style={
								index === 0 ? undefined : { display: "none" }
							}
						>
							<Outlines
								level={level}
								index={index}
								onOpen={open}
							/>
						</g>
					))}
				</svg>
				<figcaption className="mt-2 text-center text-[13px] text-slate-500">
					{target === LAST
						? "Each dot is a postcode"
						: `${ZOOM_LEVELS[target].areas.length} ${["regions", "councils", "wards", "neighbourhoods"][target]}`}
				</figcaption>
			</figure>
		</div>
	);
}
