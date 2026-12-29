"use client";

import { useState } from "react";
import ShowSql from "@/components/download/ShowSql";
import {
	FINGERPRINT,
	SUBJECTS,
	figureOf,
	fingerprintsOf,
	matchSql,
	matchesOf,
	milesBetween,
	type Council,
} from "@/lib/download/subjects";

const FIRST = "E06000009"; // Blackpool

/** Rounded, so the server and the browser write the same attribute. */
const tidy = (n: number) => Math.round(n * 100) / 100;

/** Size of the drawing, and of the gap its labels stand off it. */
const RADIUS = 118;
const LABELS = 131;

/** A point on a spoke, `reach` of the way out to `radius`. */
const onSpoke = (spoke: number, reach: number, radius: number) => {
	const angle = ((spoke + 0.5) / FINGERPRINT.length) * 2 * Math.PI;
	return [
		tidy(Math.sin(angle) * reach * radius),
		tidy(-Math.cos(angle) * reach * radius),
	] as const;
};

/** A rounded outline through a council's standing on every spoke. */
const outline = (print: readonly number[], radius: number) => {
	// Kept off the centre, so the lowest standing still has a shape.
	const at = print.map((rank, spoke) =>
		onSpoke(spoke, 0.1 + 0.9 * rank, radius),
	);
	const near = (index: number) => at[(index + at.length) % at.length];
	const curves = at.map((from, index) => {
		const [before, to, after] = [
			near(index - 1),
			near(index + 1),
			near(index + 2),
		];
		const control = [
			from[0] + (to[0] - before[0]) / 7,
			from[1] + (to[1] - before[1]) / 7,
			to[0] - (after[0] - from[0]) / 7,
			to[1] - (after[1] - from[1]) / 7,
			to[0],
			to[1],
		];
		return `C${control.map((n) => n.toFixed(1)).join(" ")}`;
	});
	return `M${at[0].map((n) => n.toFixed(1)).join(" ")}${curves.join("")}Z`;
};

/** A figure without its unit where the label already says it. */
const bare = (figure: string) => figure.replace(" years", "");

/** An outline that eases into the next one where the browser can. */
function Print({
	print,
	radius,
	className,
	strokeWidth,
}: {
	print: readonly number[];
	radius: number;
	className: string;
	strokeWidth: number;
}) {
	const d = outline(print, radius);
	return (
		<path
			d={d}
			style={{ d: `path("${d}")` } as React.CSSProperties}
			strokeWidth={strokeWidth}
			className={`transition-[d] duration-500 motion-reduce:transition-none ${className}`}
		/>
	);
}

/** One council's fingerprint laid over those of the councils most like it. */
export default function PlaceTwins({
	councils,
}: {
	councils: readonly Council[];
}) {
	const [code, setCode] = useState(FIRST);
	const [picked, setPicked] = useState<string | null>(null);

	const prints = fingerprintsOf(councils);
	const byCode = new Map(councils.map((council) => [council.code, council]));
	const matches = matchesOf(prints, code);
	const own = byCode.get(code)!;
	const shown = matches.find((match) => match.code === picked) ?? matches[0];
	const other = byCode.get(shown.code)!;

	return (
		<div className="min-w-0">
			<div className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-12">
				<svg
					role="img"
					aria-label={`${own.name} and ${other.name} compared on ${FINGERPRINT.length} subjects.`}
					viewBox="-230 -168 460 336"
					className="mx-auto block w-full max-w-[580px]"
				>
					{[0.325, 0.55, 0.775, 1].map((ring) => (
						<circle
							key={ring}
							r={RADIUS * ring}
							className="fill-none stroke-slate-900/[0.1]"
						/>
					))}
					{FINGERPRINT.map((id, spoke) => {
						const [x, y] = onSpoke(spoke, 1, RADIUS);
						return (
							<line
								key={id}
								x2={x}
								y2={y}
								className="stroke-slate-900/[0.1]"
							/>
						);
					})}
					<Print
						print={prints.get(other.code)!}
						radius={RADIUS}
						strokeWidth={2.5}
						className="fill-sky-600/20 stroke-sky-600"
					/>
					<Print
						print={prints.get(code)!}
						radius={RADIUS}
						strokeWidth={2.5}
						className="fill-emerald-600/20 stroke-emerald-600"
					/>
					{FINGERPRINT.map((id, spoke) => {
						const [x, y] = onSpoke(spoke, 1, LABELS);
						const { short, format } = SUBJECTS[id];
						return (
							<text
								key={id}
								x={x}
								y={y + (y < 0 ? -12 : 8)}
								textAnchor={x > 0 ? "start" : "end"}
								className="text-[12.5px] tabular-nums sm:text-[11.5px]"
							>
								<tspan className="fill-slate-600">
									{short}
								</tspan>
								<tspan
									x={x}
									dy={16}
									className="fill-emerald-700 font-medium"
								>
									{bare(format(figureOf(own, id)!))}
								</tspan>
								<tspan
									dx={6}
									className="fill-sky-700 font-medium"
								>
									{bare(format(figureOf(other, id)!))}
								</tspan>
							</text>
						);
					})}
				</svg>
				<div className="min-w-0">
					<label className="block">
						<span className="block text-[13px] text-slate-500">
							Choose a council
						</span>
						<select
							value={code}
							onChange={(event) => {
								setCode(event.target.value);
								setPicked(null);
							}}
							className="mt-1.5 w-full cursor-pointer rounded-md border border-emerald-700/40 bg-emerald-50 px-3 py-2.5 text-[17px] font-semibold text-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
						>
							{councils
								.filter((council) => prints.has(council.code))
								.map((council) => (
									<option
										key={council.code}
										value={council.code}
									>
										{council.name}
									</option>
								))}
						</select>
					</label>
					<p
						aria-live="polite"
						className="mt-5 text-[15px] leading-[1.6] text-slate-600"
					>
						Out of {prints.size} councils, the one most like{" "}
						{own.name} is{" "}
						<span className="font-medium text-sky-700">
							{byCode.get(matches[0].code)!.name}
						</span>
						,{" "}
						{Math.round(
							milesBetween(own, byCode.get(matches[0].code)!),
						)}{" "}
						miles away.
					</p>
					<ul className="mt-4 grid gap-1.5">
						{matches.map((match) => {
							const council = byCode.get(match.code)!;
							const active = match.code === shown.code;
							return (
								<li key={match.code}>
									<button
										type="button"
										aria-pressed={active}
										onClick={() => setPicked(match.code)}
										className={`flex w-full cursor-pointer items-center gap-3.5 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
											active
												? "border-sky-700/30 bg-sky-50"
												: "border-transparent hover:bg-slate-900/[0.04]"
										}`}
									>
										<svg
											aria-hidden
											viewBox="-22 -22 44 44"
											className="h-11 w-11 shrink-0"
										>
											<Print
												print={prints.get(code)!}
												radius={20}
												strokeWidth={0}
												className="fill-emerald-600/25"
											/>
											<Print
												print={prints.get(match.code)!}
												radius={20}
												strokeWidth={1.4}
												className="fill-none stroke-sky-600"
											/>
										</svg>
										<span className="min-w-0 flex-1">
											<span className="block truncate text-[14.5px] font-medium text-slate-900">
												{council.name}
											</span>
											<span className="block text-[12.5px] text-slate-500 tabular-nums">
												{Math.round(
													milesBetween(own, council),
												)}{" "}
												miles away
											</span>
										</span>
										<span className="shrink-0 text-[14px] font-medium text-slate-700 tabular-nums">
											{Math.round(100 - 100 * match.gap)}%
											alike
										</span>
									</button>
								</li>
							);
						})}
					</ul>
				</div>
			</div>
			<p className="mt-5 max-w-[760px] text-[13px] leading-[1.6] text-slate-500">
				Further from the centre means higher than more councils in
				England. &ldquo;Alike&rdquo; is how close the two stand across
				all eight. Swap in any subjects you care about.
			</p>
			<ShowSql sql={matchSql(code)} />
		</div>
	);
}
