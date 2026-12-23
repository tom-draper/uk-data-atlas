"use client";

import {
	type KeyboardEvent,
	type PointerEvent,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import {
	chartChange,
	chartFigure,
	chartLabel,
	chartPaths,
	chartScale,
	type LineChartData,
} from "@/lib/charts/lineChart";

/** Moves labels that would overlap apart, as percentages down the chart. */
function spread(tops: number[], gap: number) {
	const order = tops
		.map((_, index) => index)
		.sort((a, b) => tops[a]! - tops[b]!);
	const placed = [...tops];
	order.slice(1).forEach((index, before) => {
		const above = order[before]!;
		const short = gap - (placed[index]! - placed[above]!);
		if (short <= 0) return;
		placed[above]! -= short / 2;
		placed[index]! += short / 2;
	});
	return placed;
}

/** The points being read: one, or two to measure the change between. */
type Reading = { from: number; to: number };

/** Holds a chart back until it scrolls into view, then lets it draw. */
function useDrawOnView() {
	const ref = useRef<HTMLDivElement>(null);
	const [waiting, setWaiting] = useState(false);
	useEffect(() => {
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry) return;
				if (entry.isIntersecting) {
					setWaiting(false);
					observer.disconnect();
				} else if (entry.boundingClientRect.top > 0) setWaiting(true);
			},
			{ rootMargin: "0px 0px -25% 0px" },
		);
		observer.observe(ref.current!);
		return () => observer.disconnect();
	}, []);
	return { ref, waiting };
}

/**
 * A chart to explore: point at or slide along it to read any period, drag with
 * a mouse to measure a change, or use the arrow keys, with Shift to measure.
 */
export function ChartPlot({
	chart,
	className,
	named = true,
}: {
	chart: LineChartData;
	/** False where a legend beside the chart names its lines instead. */
	named?: boolean;
	/** Its height and the space above it. */
	className: string;
}) {
	const { ref, waiting } = useDrawOnView();
	const dragging = useRef(false);
	const [reading, setReading] = useState<Reading | null>(null);
	const id = useId();

	const { x, y } = chartScale(chart);
	const { points, series, event, band, ticks } = chart;
	const end = points.length - 1;
	const last = points[end]!;
	const tick = (value: number) => chartLabel(value, { ...chart, digits: 0 });
	const longest = Math.max(...ticks.map((at) => tick(at).length));
	const marginLeft = `${longest * 0.5 + 0.75}rem`;
	// A fill reads as an amount, so only a scale from nothing has one.
	const filled = series.length === 1 && ticks[0] === 0;

	const labelTops = spread(
		last.values.map(y),
		named && series.length > 1 ? 15 : 9,
	);

	const measuring = reading !== null && reading.from !== reading.to;
	const first = reading && points[Math.min(reading.from, reading.to)]!;
	const second = reading && points[Math.max(reading.from, reading.to)]!;
	const lit = {
		from: measuring ? x(first!.at) : -5,
		to: second ? x(second.at) : 105,
	};
	const middle = reading ? (x(first!.at) + x(second!.at)) / 2 : 0;
	const readingText = reading
		? `${measuring ? `${first!.name} to ${second!.name}` : first!.name}: ${series
				.map(({ name }, index) => {
					const value = measuring
						? chartChange(
								first!.values[index]!,
								second!.values[index]!,
								chart,
							)
						: chartFigure(first!.values[index]!, chart);
					return `${name} ${value}`;
				})
				.join(", ")}`
		: `${last.name}: ${series.map(({ name }, index) => `${name} ${chartFigure(last.values[index]!, chart)}`).join(", ")}`;

	const nearest = ({ clientX }: PointerEvent) => {
		const { left, width } = ref.current!.getBoundingClientRect();
		const across = ((clientX - left) / width) * 100;
		return points.reduce(
			(best, { at }, index) =>
				Math.abs(x(at) - across) <
				Math.abs(x(points[best]!.at) - across)
					? index
					: best,
			0,
		);
	};
	const onPointerDown = (pointer: PointerEvent<HTMLDivElement>) => {
		const at = nearest(pointer);
		setReading({ from: at, to: at });
		if (pointer.pointerType !== "mouse" || pointer.button !== 0) return;
		dragging.current = true;
		pointer.currentTarget.setPointerCapture(pointer.pointerId);
	};
	const onPointerMove = (pointer: PointerEvent) => {
		const at = nearest(pointer);
		if (dragging.current) {
			setReading((now) => ({ from: now?.from ?? at, to: at }));
		} else if (!measuring) setReading({ from: at, to: at });
	};
	const onKeyDown = (key: KeyboardEvent) => {
		const from = reading?.from ?? end;
		const now = reading?.to ?? end;
		const to = {
			ArrowLeft: reading ? now - 1 : end,
			ArrowRight: now + 1,
			Home: 0,
			End: end,
		}[key.key];
		if (key.key === "Escape") setReading(null);
		if (to === undefined) return;
		key.preventDefault();
		const at = Math.min(end, Math.max(0, to));
		setReading({ from: key.shiftKey ? from : at, to: at });
	};

	const paths = chartPaths(chart);
	const lines = (
		<>
			{filled && (
				<path
					d={`${paths[0]!.d}L100,100L0,100Z`}
					fill={`url(#${id}-fill)`}
				/>
			)}
			{paths.map(({ name, color, d }) => (
				<path
					key={name}
					d={d}
					fill="none"
					stroke={color}
					strokeWidth={3}
					strokeLinecap="round"
					strokeLinejoin="round"
					vectorEffect="non-scaling-stroke"
				/>
			))}
		</>
	);

	return (
		<>
			<div
				ref={ref}
				className={`relative mr-14 touch-pan-y rounded-sm outline-offset-8 select-none sm:mr-18 ${className}`}
				style={{ marginLeft }}
				role="slider"
				tabIndex={0}
				aria-label={`${chart.title}, by ${chart.periodLabel.toLowerCase()}`}
				aria-valuemin={0}
				aria-valuemax={end}
				aria-valuenow={reading?.to ?? end}
				aria-valuetext={readingText}
				onKeyDown={onKeyDown}
				onBlur={() => setReading(null)}
			>
				{ticks.map((value) => (
					<div
						key={value}
						className="absolute inset-x-0 border-t border-slate-900/[0.08]"
						style={{ top: `${y(value)}%` }}
					>
						<span className="absolute right-full -translate-y-1/2 pr-2 text-[12px] text-slate-500 tabular-nums">
							{tick(value)}
						</span>
					</div>
				))}
				{band && (
					<div
						className="absolute inset-y-0 bg-slate-400/20"
						style={{
							left: `${x(band.from)}%`,
							width: `${x(band.to) - x(band.from)}%`,
						}}
					>
						<span className="absolute bottom-1.5 left-1/2 -translate-x-1/2 text-[12.5px] font-medium whitespace-nowrap text-slate-700">
							{band.label}
						</span>
					</div>
				)}
				{event && (
					<div
						className="absolute inset-y-0 border-l border-dashed border-slate-500"
						style={{ left: `${x(event.at)}%` }}
					>
						<span
							className={`absolute bottom-full -translate-x-1/2 pb-1 text-[12.5px] font-medium whitespace-nowrap text-slate-700 transition-opacity ${reading ? "opacity-0" : ""}`}
						>
							{event.label}
						</span>
					</div>
				)}
				<div
					className={`pointer-events-none absolute inset-0 ${waiting ? "chart-waiting" : "chart-draw"}`}
				>
					<svg
						viewBox="0 0 100 100"
						preserveAspectRatio="none"
						className="h-full w-full overflow-visible"
						aria-hidden
					>
						<defs>
							<linearGradient
								id={`${id}-fill`}
								x1="0"
								x2="0"
								y1="0"
								y2="1"
							>
								<stop
									offset="0"
									stopColor={series[0]!.color}
									stopOpacity={0.32}
								/>
								<stop
									offset="1"
									stopColor={series[0]!.color}
									stopOpacity={0}
								/>
							</linearGradient>
							<clipPath id={`${id}-lit`}>
								<rect
									x={lit.from}
									width={lit.to - lit.from}
									y={-20}
									height={140}
								/>
							</clipPath>
						</defs>
						{reading && <g opacity={0.22}>{lines}</g>}
						<g clipPath={`url(#${id}-lit)`}>{lines}</g>
					</svg>
				</div>
				<div
					className={`pointer-events-none absolute inset-y-0 left-full ${waiting ? "opacity-0" : "chart-arrive"}`}
				>
					{series.map(({ name, color }, index) => (
						<div
							key={name}
							className={`transition-opacity ${reading && second !== last ? "opacity-30" : ""}`}
						>
							<i
								className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-page"
								style={{
									top: `${y(last.values[index]!)}%`,
									background: color,
								}}
							/>
							<span
								className="absolute left-3 -translate-y-1/2 text-[13px] leading-tight text-slate-600"
								style={{ top: `${labelTops[index]}%` }}
							>
								{named && (series.length > 1 ? name : last.at)}
								<strong className="block text-[15px] font-semibold text-slate-900 tabular-nums">
									{chartLabel(last.values[index]!, chart)}
								</strong>
							</span>
						</div>
					))}
				</div>
				{reading && (
					<div className="pointer-events-none absolute inset-0 z-10">
						{[...new Set([first!, second!])].map((point) => (
							<div
								key={point.at}
								className="absolute inset-y-0 w-px bg-slate-900/50"
								style={{ left: `${x(point.at)}%` }}
							>
								{series.map(({ name, color }, index) => (
									<i
										key={name}
										className="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-3 ring-page"
										style={{
											top: `${y(point.values[index]!)}%`,
											background: color,
										}}
									/>
								))}
							</div>
						))}
						<div
							data-reading
							className="absolute bottom-full mb-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-[13px] leading-snug whitespace-nowrap text-white tabular-nums shadow-lg"
							style={{
								left: `${middle}%`,
								// Leans inwards near the ends, to stay on the chart.
								transform: `translateX(-${middle}%)`,
							}}
						>
							<span className="block text-[12px] text-slate-300">
								{measuring
									? `${first!.name} to ${second!.name}`
									: first!.name}
							</span>
							<span
								className={`flex gap-x-4 ${named ? "" : "flex-col"}`}
							>
								{series.map(({ name, color }, index) => (
									<span
										key={name}
										className="flex items-center gap-1.5"
									>
										{series.length > 1 && (
											<>
												<i
													className="h-0.5 w-3"
													style={{
														background: color,
													}}
												/>
												{name}
											</>
										)}
										<strong className="text-[15px] font-semibold">
											{measuring
												? chartChange(
														first!.values[index]!,
														second!.values[index]!,
														chart,
													)
												: chartFigure(
														first!.values[index]!,
														chart,
													)}
										</strong>
									</span>
								))}
							</span>
						</div>
					</div>
				)}
				<div
					className="absolute -inset-x-3 inset-y-0 z-20 cursor-crosshair"
					onPointerDown={onPointerDown}
					onPointerMove={onPointerMove}
					onPointerUp={() => {
						dragging.current = false;
					}}
					onPointerCancel={() => {
						dragging.current = false;
						setReading(null);
					}}
					onPointerLeave={({ pointerType }) => {
						if (pointerType === "mouse" && !measuring)
							setReading(null);
					}}
				/>
			</div>
			<div
				aria-hidden
				className="relative mt-2 mr-14 h-4 text-[12px] text-slate-500 tabular-nums sm:mr-18"
				style={{ marginLeft }}
			>
				{chart.years.map((year) => (
					<span
						key={year}
						className="absolute -translate-x-1/2"
						style={{ left: `${x(year)}%` }}
					>
						{year}
					</span>
				))}
			</div>
		</>
	);
}

/** Says what the charts can do, in the words for a mouse or for a finger. */
export function ChartHint() {
	return (
		<>
			<span className="pointer-coarse:hidden">
				Point at a chart to read any year. Drag across it to measure the
				change.
			</span>
			<span className="hidden pointer-coarse:inline">
				Slide along a chart to read any year.
			</span>
		</>
	);
}
