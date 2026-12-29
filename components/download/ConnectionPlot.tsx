"use client";

import { useState, type PointerEvent } from "react";
import ShowSql from "@/components/download/ShowSql";
import { paperCard } from "@/lib/docs/theme";
import {
	HUNCHES,
	SUBJECTS,
	SUBJECT_IDS,
	connectionSql,
	fitOf,
	pointsOf,
	type Council,
	type SubjectId,
} from "@/lib/download/subjects";

const isLondon = ({ code }: Council) => code.startsWith("E09");

/** The axis from its lowest figure to its highest, with room at each end. */
const rangeOf = (values: readonly number[]) => {
	const low = Math.min(...values);
	const high = Math.max(...values);
	const room = (high - low) * 0.05;
	return { low: low - room, span: high - low + 2 * room };
};

/** How strong a correlation is, in words. */
const strengthOf = (r: number) => {
	const size = Math.abs(r);
	if (size >= 0.7) return "Strong link";
	if (size >= 0.4) return "Clear link";
	return size >= 0.2 ? "Weak link" : "No real link";
};

function SubjectPicker({
	label,
	value,
	other,
	onChange,
}: {
	label: string;
	value: SubjectId;
	/** The subject on the other axis, which can't be picked twice. */
	other: SubjectId;
	onChange: (id: SubjectId) => void;
}) {
	return (
		<label className="block min-w-0">
			<span className="block text-[13px] text-slate-500">{label}</span>
			<select
				value={value}
				onChange={(event) => onChange(event.target.value as SubjectId)}
				className="mt-1.5 w-full cursor-pointer rounded-md border border-slate-900/15 bg-white/70 px-3 py-2 text-[14px] font-medium text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
			>
				{SUBJECT_IDS.map((id) => (
					<option key={id} value={id} disabled={id === other}>
						{SUBJECTS[id].label}
					</option>
				))}
			</select>
		</label>
	);
}

/** Every council in England, moving into place as the subjects change. */
export default function ConnectionPlot({
	councils,
}: {
	councils: readonly Council[];
}) {
	const [[x, y], setPair] = useState<readonly [SubjectId, SubjectId]>([
		HUNCHES[0].x,
		HUNCHES[0].y,
	]);
	const [hovered, setHovered] = useState<string | null>(null);

	const points = pointsOf(councils, x, y);
	const { r, slope, intercept, exception } = fitOf(points);
	const across = rangeOf(points.map((point) => point.x));
	const up = rangeOf(points.map((point) => point.y));
	const left = (value: number) => (100 * (value - across.low)) / across.span;
	const top = (value: number) => 100 - (100 * (value - up.low)) / up.span;
	const most = Math.max(...councils.map(({ population }) => population));
	const plotted = new Map(points.map((point) => [point.council.code, point]));
	const pointed = plotted.get(hovered ?? exception.code);
	const end = across.low + across.span;
	const linked = Math.abs(r) >= 0.2;

	const point = (event: PointerEvent<HTMLDivElement>) => {
		const box = event.currentTarget.getBoundingClientRect();
		let nearest: string | null = null;
		let distance = 28;
		for (const { council, ...at } of points) {
			const gap = Math.hypot(
				(left(at.x) * box.width) / 100 - (event.clientX - box.left),
				(top(at.y) * box.height) / 100 - (event.clientY - box.top),
			);
			if (gap < distance) [nearest, distance] = [council.code, gap];
		}
		setHovered(nearest);
	};

	return (
		<div className="min-w-0">
			<div
				role="group"
				aria-label="Questions to try"
				className="flex flex-wrap gap-2"
			>
				{HUNCHES.map((hunch) => {
					const active = hunch.x === x && hunch.y === y;
					return (
						<button
							key={hunch.question}
							type="button"
							aria-pressed={active}
							onClick={() => setPair([hunch.x, hunch.y])}
							className={`cursor-pointer rounded-full border px-4 py-2 text-left text-[14px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
								active
									? "border-emerald-700/40 bg-emerald-50 text-emerald-800"
									: "border-slate-900/10 bg-white/50 text-slate-600 hover:bg-white/90 hover:text-slate-900"
							}`}
						>
							{hunch.question}
						</button>
					);
				})}
			</div>
			<div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] lg:gap-12">
				<div className="min-w-0">
					<p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px]">
						<span className="font-medium text-slate-800">
							↑ {SUBJECTS[y].label}
							<span className="font-normal text-slate-500">
								, {SUBJECTS[y].when}
							</span>
						</span>
						<span className="flex gap-3 text-slate-500">
							<span className="flex items-center gap-1.5">
								<span
									aria-hidden
									className="h-2.5 w-2.5 rounded-full bg-sky-600/70"
								/>
								London
							</span>
							<span className="flex items-center gap-1.5">
								<span
									aria-hidden
									className="h-2.5 w-2.5 rounded-full bg-emerald-600/70"
								/>
								Elsewhere
							</span>
						</span>
					</p>
					<div
						role="img"
						aria-label={`Scatter plot of ${points.length} councils, ${SUBJECTS[x].label} against ${SUBJECTS[y].label}. ${strengthOf(r)}, correlation ${r.toFixed(2)}.`}
						onPointerMove={point}
						onPointerDown={point}
						onPointerLeave={() => setHovered(null)}
						className="@container-size relative mt-3 aspect-square cursor-crosshair overflow-hidden border-b border-l border-slate-900/25 sm:aspect-[1.5]"
					>
						<svg
							aria-hidden
							viewBox="0 0 100 100"
							preserveAspectRatio="none"
							className="absolute inset-0 h-full w-full"
						>
							{[25, 50, 75].map((at) => (
								<path
									key={at}
									d={`M0 ${at}H100M${at} 0V100`}
									className="stroke-slate-900/[0.06]"
									vectorEffect="non-scaling-stroke"
								/>
							))}
							{linked && (
								<line
									x1={0}
									x2={100}
									y1={top(intercept + slope * across.low)}
									y2={top(intercept + slope * end)}
									className="stroke-slate-500"
									strokeWidth={1.5}
									strokeDasharray="5 5"
									vectorEffect="non-scaling-stroke"
								/>
							)}
						</svg>
						{councils.map((council) => {
							const at = plotted.get(council.code);
							const size =
								6 +
								16 *
									Math.sqrt(
										council.population / Math.max(1, most),
									);
							return (
								<span
									key={council.code}
									className={`absolute top-0 left-0 rounded-full transition-[transform,opacity] duration-700 ease-in-out motion-reduce:transition-none ${
										isLondon(council)
											? "bg-sky-600/65"
											: "bg-emerald-600/55"
									} ${at ? "" : "opacity-0"}`}
									style={{
										width: size,
										height: size,
										margin: -size / 2,
										transform: `translate(${at ? left(at.x).toFixed(2) : 0}cqw, ${at ? top(at.y).toFixed(2) : 100}cqh)`,
									}}
								/>
							);
						})}
						{pointed && (
							<span
								key={pointed.council.code}
								className="pointer-events-none absolute"
								style={{
									left: `${left(pointed.x)}%`,
									top: `${top(pointed.y)}%`,
								}}
							>
								<span className="absolute -top-3 -left-3 h-6 w-6 rounded-full border-2 border-slate-900" />
								<span
									className={`absolute w-max max-w-[190px] rounded-md bg-white px-2.5 py-1.5 text-[12.5px] leading-[1.45] text-slate-600 shadow-sm ${
										left(pointed.x) > 50
											? "right-5"
											: "left-5"
									} ${top(pointed.y) > 50 ? "bottom-1" : "top-1"}`}
									style={{ boxShadow: paperCard.boxShadow }}
								>
									<span className="block font-medium text-slate-900">
										{pointed.council.name}
									</span>
									<span className="block tabular-nums">
										↑ {SUBJECTS[y].format(pointed.y)}
									</span>
									<span className="block tabular-nums">
										→ {SUBJECTS[x].format(pointed.x)}
									</span>
								</span>
							</span>
						)}
					</div>
					<p className="mt-2 text-right text-[13px] font-medium text-slate-800">
						{SUBJECTS[x].label}
						<span className="font-normal text-slate-500">
							, {SUBJECTS[x].when}
						</span>{" "}
						→
					</p>
				</div>
				<div className="flex min-w-0 flex-col justify-between gap-7">
					<div className="grid gap-4">
						<SubjectPicker
							label="Compare"
							value={x}
							other={y}
							onChange={(id) => setPair([id, y])}
						/>
						<SubjectPicker
							label="with"
							value={y}
							other={x}
							onChange={(id) => setPair([x, id])}
						/>
					</div>
					<div aria-live="polite">
						<p className="text-[34px] leading-none font-semibold tracking-tight text-slate-900">
							{strengthOf(r)}
						</p>
						<p className="mt-3 text-[15px] leading-[1.6] text-slate-600">
							{linked
								? `Councils with ${SUBJECTS[x].more} tend to have ${r > 0 ? SUBJECTS[y].more : SUBJECTS[y].less}. ${exception.name} is the biggest exception.`
								: "Knowing one tells you almost nothing about the other."}
						</p>
						<div className="mt-6">
							<div
								aria-hidden
								className="relative h-2 rounded-full bg-slate-900/[0.08]"
							>
								<span
									className="absolute inset-y-0 rounded-full bg-emerald-600/70 transition-[left,right] duration-700"
									style={{
										left: `${50 + Math.min(0, r) * 50}%`,
										right: `${50 - Math.max(0, r) * 50}%`,
									}}
								/>
								<span className="absolute -inset-y-1 left-1/2 w-px bg-slate-900/40" />
							</div>
							<div className="mt-2 flex justify-between text-[12px] text-slate-500">
								<span>Opposite</span>
								<span className="font-medium text-slate-800 tabular-nums">
									Correlation {r.toFixed(2)}
								</span>
								<span>Together</span>
							</div>
						</div>
					</div>
					<p className="text-[13px] leading-[1.6] text-slate-500">
						{points.length} councils in England, larger dots for
						more residents. A link shows what goes together, not
						what causes it.
					</p>
				</div>
			</div>
			<ShowSql sql={connectionSql(x, y)} />
		</div>
	);
}
