import type { ReactNode } from "react";
import ShowSql from "@/components/download/ShowSql";
import { Card } from "@/components/docs/Page";
import { paperCard } from "@/lib/docs/theme";
import { SEAT, SOURCED } from "@/lib/download/examples";
import type { LatestFigures } from "@/lib/download/freshness.server";

/** One feature of the database: a claim, a line or two, and the evidence. */
export function Feature({
	id,
	title,
	lede,
	children,
	aside,
}: {
	id: string;
	title: string;
	lede: ReactNode;
	/** The example, under the text or beside it when `aside` is given. */
	children?: ReactNode;
	aside?: ReactNode;
}) {
	const text = (
		<div>
			<h2
				id={id}
				className="scroll-mt-24 text-[26px] leading-[1.2] font-semibold tracking-tight text-balance text-slate-900 sm:text-[30px]"
			>
				{title}
			</h2>
			<p className="mt-3 max-w-[620px] text-[16px] leading-[1.65] text-slate-600">
				{lede}
			</p>
		</div>
	);
	return (
		<section aria-labelledby={id} className="mt-20 sm:mt-24">
			{aside ? (
				<div className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-2 lg:gap-14">
					<div className="min-w-0">
						{text}
						{children}
					</div>
					{aside}
				</div>
			) : (
				<>
					{text}
					<div className="mt-7">{children}</div>
				</>
			)}
		</section>
	);
}

/** Labour's share in Manchester Central at five elections on one boundary. */
export function SeatTrend() {
	return (
		<div className="min-w-0">
			<figure className="overflow-hidden rounded-lg" style={paperCard}>
				<figcaption className="border-b border-slate-900/[0.07] px-4 py-3">
					<span className="block text-[14px] font-medium text-slate-800">
						Labour vote share, Manchester Central
					</span>
					<span className="block text-[12.5px] text-slate-500">
						Every election on the 2024 boundary
					</span>
				</figcaption>
				<ul className="grid gap-3 px-4 py-4">
					{SEAT.rows.map(([period, method, share]) => {
						const published = method === "published";
						return (
							<li
								key={period}
								className="grid grid-cols-[2.5rem_minmax(0,1fr)_3.25rem_4.75rem] items-center gap-3 text-[13px]"
							>
								<span className="text-slate-800 tabular-nums">
									{String(period).slice(0, 4)}
								</span>
								<span
									aria-hidden
									className="block h-[8px] overflow-hidden rounded-full bg-slate-900/[0.07]"
								>
									<span
										className={`block h-full rounded-full ${published ? "bg-emerald-600/80" : "bg-sky-600/70"}`}
										style={{ width: `${share}%` }}
									/>
								</span>
								<span className="text-right text-slate-800 tabular-nums">
									{Number(share).toFixed(1)}%
								</span>
								<span
									className={`text-[12px] ${published ? "text-emerald-700" : "text-sky-700"}`}
								>
									{method}
								</span>
							</li>
						);
					})}
				</ul>
			</figure>
			<ShowSql sql={SEAT.sql} />
		</div>
	);
}

/**
 * One real split from the population-overlap crosswalk between 2024
 * constituencies and 2025 councils. Weights by residents.
 */
const CROSSWALK_EXAMPLE = {
	from: "Arundel and South Downs",
	to: [
		{ name: "Horsham", weight: 0.436 },
		{ name: "Chichester", weight: 0.37 },
		{ name: "Arun", weight: 0.194 },
	],
};

/** A constituency split across councils, with its weights as bars. */
export function CrosswalkSplit() {
	const { from, to } = CROSSWALK_EXAMPLE;
	return (
		<figure
			className="min-w-0 overflow-hidden rounded-lg"
			style={paperCard}
		>
			<figcaption className="border-b border-slate-900/[0.07] px-4 py-3">
				<span className="block text-[14px] font-medium text-slate-800">
					{from}
				</span>
				<span className="block text-[12.5px] text-slate-500">
					2024 constituency, split across 2025 councils by residents
				</span>
			</figcaption>
			<ul className="grid gap-3 px-4 py-4">
				{to.map(({ name, weight }) => (
					<li key={name}>
						<div className="flex justify-between text-[13px]">
							<span className="text-slate-800">{name}</span>
							<span className="font-mono text-[12px] text-slate-500 tabular-nums">
								{weight.toFixed(3)}
							</span>
						</div>
						<span
							aria-hidden
							className="mt-1.5 block h-[6px] overflow-hidden rounded-full bg-slate-900/[0.07]"
						>
							<span
								className="block h-full rounded-full bg-sky-600/70"
								style={{ width: `${weight * 100}%` }}
							/>
						</span>
					</li>
				))}
			</ul>
		</figure>
	);
}

/** The newest period held for datasets readers know. */
export function Latest({ figures }: { figures: readonly LatestFigures[] }) {
	return (
		<Card className="px-5 py-2">
			<ul className="divide-y divide-slate-900/[0.06]">
				{figures.map(({ dataset, label, publisher, period }) => (
					<li
						key={dataset}
						className="flex items-baseline justify-between gap-5 py-2.5"
					>
						<span className="min-w-0">
							<span className="block text-[14.5px] font-medium text-slate-900">
								{label}
							</span>
							<span className="block truncate text-[12.5px] text-slate-500">
								{publisher}
							</span>
						</span>
						<span className="shrink-0 text-right text-[13.5px] text-slate-700 tabular-nums">
							{period}
						</span>
					</li>
				))}
			</ul>
		</Card>
	);
}

/** One converted figure with its working and the credit to print with it. */
export function SourcedFigure() {
	const [value, , , , , attribution] = SOURCED.rows[0];
	const facts: [string, string][] = [
		["Published as", "Counts for small neighbourhoods (LSOAs)"],
		["Converted by", "Adding up the counts, then dividing again"],
		["Licence", "Open Government Licence v3.0, commercial use allowed"],
		["Credit to print", String(attribution)],
	];
	return (
		<div className="min-w-0">
			<Card className="p-5 sm:p-6">
				<p className="text-[13.5px] text-slate-500">
					Households in fuel poverty, Manchester Central, 2024
				</p>
				<p className="mt-1.5 text-[40px] leading-none font-semibold tracking-tight text-slate-900 tabular-nums">
					{value}%
				</p>
				<dl className="mt-5 divide-y divide-slate-900/[0.06] border-t border-slate-900/[0.06] text-[13.5px] leading-[1.55]">
					{facts.map(([label, fact]) => (
						<div
							key={label}
							className="grid gap-x-4 py-2.5 sm:grid-cols-[7.5rem_minmax(0,1fr)]"
						>
							<dt className="text-slate-500">{label}</dt>
							<dd className="text-slate-800">{fact}</dd>
						</div>
					))}
				</dl>
			</Card>
			<ShowSql sql={SOURCED.sql} />
		</div>
	);
}
