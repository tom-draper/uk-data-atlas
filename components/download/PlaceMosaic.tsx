"use client";

import { useState, type ReactNode } from "react";
import { paperCard } from "@/lib/docs/theme";
import type { PlaceProfile, Series } from "@/lib/download/showcase";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

const last = (series: Series) => series[series.length - 1];
const pounds = (value: number) =>
	value >= 1_000_000
		? `£${(value / 1_000_000).toFixed(2)}m`
		: `£${Math.round(value / 1000)}k`;

/** One subject's tile. Tiles arrive in turn when the place changes. */
function Tile({
	order,
	title,
	when,
	className = "",
	children,
}: {
	order: number;
	title: string;
	when: string;
	className?: string;
	children: ReactNode;
}) {
	return (
		<li
			className={`flex min-w-0 flex-col overflow-hidden rounded-lg p-4 motion-safe:animate-[mosaic-in_420ms_ease-out_backwards] ${className}`}
			style={{ ...paperCard, animationDelay: `${order * 45}ms` }}
		>
			<p className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
				<span className="font-medium text-slate-800">{title}</span>
				<span className="text-slate-500 tabular-nums">{when}</span>
			</p>
			<div className="mt-3 flex min-h-0 flex-1 flex-col justify-end">
				{children}
			</div>
		</li>
	);
}

const Big = ({ children }: { children: ReactNode }) => (
	<p className="text-[24px] leading-none font-semibold tracking-tight text-slate-900 tabular-nums">
		{children}
	</p>
);

/** Points across a 100 by 100 box, from zero to the series' own peak. */
const trace = (series: Series) => {
	const peak = Math.max(...series.map(([, value]) => value));
	return series
		.map(
			([, value], index) =>
				`${((100 * index) / (series.length - 1)).toFixed(2)} ${(100 - (96 * value) / peak).toFixed(2)}`,
		)
		.join("L");
};

function Population({ series }: { series: Series }) {
	const [first] = series;
	const [, now] = last(series);
	const change = (100 * (now - first[1])) / first[1];
	return (
		<>
			<p className="text-[44px] leading-none font-semibold tracking-tighter text-slate-900 tabular-nums sm:text-[56px]">
				{now.toLocaleString("en-GB")}
			</p>
			<p className="mt-2 text-[14px] text-slate-600">
				{change < 0 ? "Down" : "Up"} {Math.abs(change).toFixed(1)}%
				since {first[0]}
			</p>
			<div
				aria-hidden
				className="mt-5 -mb-4 -mx-4 flex min-h-28 flex-1 items-end gap-px"
			>
				{series.map(([year, value]) => (
					<span
						key={year}
						title={`${year}: ${value.toLocaleString("en-GB")}`}
						className="flex-1 bg-emerald-600/35 last:bg-emerald-600/80"
						style={{ height: `${(100 * value) / now}%` }}
					/>
				))}
			</div>
		</>
	);
}

function HousePrice({ series }: { series: Series }) {
	const line = trace(series);
	return (
		<div className="flex items-end gap-4">
			<div className="shrink-0">
				<Big>{pounds(last(series)[1])}</Big>
				<p className="mt-1.5 text-[12.5px] text-slate-500">
					was {pounds(series[0][1])}
				</p>
			</div>
			<svg
				aria-hidden
				viewBox="0 0 100 100"
				preserveAspectRatio="none"
				className="h-[84px] min-w-0 flex-1"
			>
				<path
					d={`M0 100L${line}L100 100Z`}
					className="fill-sky-600/15"
				/>
				<path
					d={`M${line}`}
					className="fill-none stroke-sky-600"
					strokeWidth={2}
					vectorEffect="non-scaling-stroke"
				/>
			</svg>
		</div>
	);
}

/** Every month as a square, a row for each month and a column a year. */
function Claimants({ series }: { series: Series }) {
	const byMonth = new Map(series);
	const values = series.map(([, value]) => value);
	const low = Math.min(...values);
	const high = Math.max(...values);
	const years = [...new Set(series.map(([month]) => month.slice(0, 4)))];
	return (
		<div className="flex items-end gap-4">
			<div className="shrink-0">
				<Big>{last(series)[1].toFixed(1)}%</Big>
				<p className="mt-1.5 text-[12.5px] text-slate-500">
					peak {high.toFixed(1)}%
				</p>
			</div>
			<div
				aria-hidden
				className="grid h-[84px] min-w-0 flex-1 grid-flow-col grid-rows-12 gap-px"
			>
				{years.flatMap((year) =>
					MONTHS.map((_, index) => {
						const month = `${year}-${String(index + 1).padStart(2, "0")}`;
						const value = byMonth.get(month);
						return (
							<span
								key={month}
								title={
									value === undefined
										? undefined
										: `${month}: ${value.toFixed(1)}%`
								}
								className="bg-emerald-700"
								style={{
									opacity:
										value === undefined
											? 0
											: 0.1 +
												(0.85 * (value - low)) /
													(high - low),
								}}
							/>
						);
					}),
				)}
			</div>
		</div>
	);
}

function FullFibre({ share }: { share: number }) {
	return (
		<div className="flex items-end justify-between gap-3">
			<Big>{Math.round(share)}%</Big>
			<div aria-hidden className="grid grid-cols-10 gap-[3px]">
				{Array.from({ length: 100 }, (_, index) => (
					<span
						key={index}
						className={`h-[6px] w-[6px] rounded-full ${99 - index < Math.round(share) ? "bg-sky-600" : "bg-slate-900/[0.12]"}`}
					/>
				))}
			</div>
		</div>
	);
}

/** Two footprints, each circle's area the tonnes a resident. */
function Emissions({ series }: { series: Series }) {
	const [from, to] = [series[0], last(series)];
	const radius = (tonnes: number) => 13.5 * Math.sqrt(tonnes);
	return (
		<div className="flex items-end justify-between gap-3">
			<div>
				<Big>{to[1].toFixed(1)}t</Big>
				<p className="mt-1.5 text-[12.5px] text-slate-500">
					was {from[1].toFixed(1)}t
				</p>
			</div>
			<svg aria-hidden viewBox="0 0 98 98" className="h-[86px] w-[86px]">
				<circle
					cx={49}
					cy={97 - radius(from[1])}
					r={radius(from[1])}
					className="fill-slate-900/[0.07] stroke-slate-400"
					strokeDasharray="3 3"
				/>
				<circle
					cx={49}
					cy={97 - radius(to[1])}
					r={radius(to[1])}
					className="fill-emerald-600/70"
				/>
			</svg>
		</div>
	);
}

/** Homes stacked inside a house, the owned ones at the bottom. */
function Tenure({ tenure }: { tenure: PlaceProfile["tenure"] }) {
	const bands = [
		{
			label: "Owned",
			count: tenure.owned + tenure.shared,
			tone: "emerald",
		},
		{ label: "Private rent", count: tenure.private, tone: "sky" },
		{ label: "Social rent", count: tenure.social, tone: "slate" },
	] as const;
	const fill = {
		emerald: "fill-emerald-600/75",
		sky: "fill-sky-600/60",
		slate: "fill-slate-400/70",
	};
	const swatch = {
		emerald: "bg-emerald-600/75",
		sky: "bg-sky-600/60",
		slate: "bg-slate-400/70",
	};
	// A house 80 wide with a 30 roof on 54 of wall. Bands share its area.
	const area = 80 * 54 + (80 * 30) / 2;
	const heightOf = (part: number) => {
		const filled = part * area;
		if (filled <= 80 * 54) return filled / 80;
		return (
			54 +
			30 * (1 - Math.sqrt(Math.max(0, 1 - (filled - 80 * 54) / 1200)))
		);
	};
	const levels = bands.map((_, index) =>
		heightOf(
			bands
				.slice(0, index + 1)
				.reduce((sum, { count }) => sum + count, 0) / tenure.total,
		),
	);
	return (
		<div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-end sm:justify-between">
			<ul className="grid gap-1 text-[12.5px] whitespace-nowrap text-slate-600">
				{[...bands].reverse().map(({ label, count, tone }) => (
					<li key={label} className="flex items-center gap-1.5">
						<span
							aria-hidden
							className={`h-2 w-2 rounded-full ${swatch[tone]}`}
						/>
						<span className="tabular-nums">
							{Math.round((100 * count) / tenure.total)}%
						</span>
						{label}
					</li>
				))}
			</ul>
			<svg
				aria-hidden
				viewBox="0 0 80 84"
				className="h-[80px] shrink-0 self-center sm:self-end"
			>
				<clipPath id="mosaic-house">
					<path d="M0 84V30L40 0L80 30V84Z" />
				</clipPath>
				<g clipPath="url(#mosaic-house)">
					{bands.map(({ label, tone }, index) => {
						const base = index === 0 ? 0 : levels[index - 1];
						return (
							<rect
								key={label}
								x={0}
								y={84 - levels[index]}
								width={80}
								height={Math.max(0, levels[index] - base - 1)}
								className={fill[tone]}
							/>
						);
					})}
				</g>
			</svg>
		</div>
	);
}

function Commute({ work }: { work: PlaceProfile["work"] }) {
	const ways = [
		["Car", work.car],
		["At home", work.home],
		["Bus or train", work.transit],
		["Walk or cycle", work.active],
	] as const;
	const most = Math.max(...ways.map(([, count]) => count));
	return (
		<ul className="grid gap-[7px] text-[12.5px]">
			{ways.map(([label, count]) => (
				<li key={label}>
					<span className="flex justify-between text-slate-600">
						{label}
						<span className="tabular-nums">
							{Math.round((100 * count) / work.total)}%
						</span>
					</span>
					<span
						aria-hidden
						className="mt-[3px] block h-[3px] rounded-full bg-sky-600/70"
						style={{ width: `${(100 * count) / most}%` }}
					/>
				</li>
			))}
		</ul>
	);
}

/** Two lifelines from birth, drawn from age 60 so the gap can be seen. */
function LifeExpectancy({ life }: { life: PlaceProfile["life"] }) {
	const lines = [
		{ label: "Women", years: last(life.women)[1], tone: "bg-emerald-600" },
		{ label: "Men", years: last(life.men)[1], tone: "bg-sky-600" },
	];
	return (
		<ul className="grid gap-3">
			{lines.map(({ label, years, tone }) => (
				<li key={label}>
					<p className="flex items-baseline justify-between">
						<span className="text-[12.5px] text-slate-600">
							{label}
						</span>
						<span className="text-[20px] leading-none font-semibold tracking-tight text-slate-900 tabular-nums">
							{years.toFixed(1)}
						</span>
					</p>
					<span
						aria-hidden
						className="relative mt-2 block h-px bg-slate-900/20"
					>
						<span
							className={`absolute -top-[4px] h-[9px] w-[9px] -translate-x-1/2 rounded-full ${tone}`}
							style={{ left: `${((years - 60) / 30) * 100}%` }}
						/>
						<span
							className={`absolute left-0 -top-px h-[3px] rounded-full opacity-60 ${tone}`}
							style={{ width: `${((years - 60) / 30) * 100}%` }}
						/>
					</span>
				</li>
			))}
			<li
				aria-hidden
				className="flex justify-between text-[11.5px] text-slate-500"
			>
				<span>60</span>
				<span>90</span>
			</li>
		</ul>
	);
}

/** The vote as a dial, remain from the left and leave from the right. */
function Referendum({ remain, leave }: { remain: number; leave: number }) {
	const share = remain / (remain + leave);
	const arc = "M8 50A42 42 0 0 1 92 50";
	const remained = Math.round(100 * share);
	return (
		<div>
			<svg aria-hidden viewBox="0 0 100 54" className="mx-auto h-[70px]">
				<path
					d={arc}
					pathLength={100}
					className="fill-none stroke-slate-400/60"
					strokeWidth={14}
				/>
				<path
					d={arc}
					pathLength={100}
					strokeDasharray={`${100 * share} 100`}
					className="fill-none stroke-sky-600/80"
					strokeWidth={14}
				/>
				<path
					d="M50 0V16"
					className="stroke-slate-900"
					strokeWidth={1}
				/>
			</svg>
			<p className="mt-2 flex justify-between text-[12.5px] text-slate-600 tabular-nums">
				<span>Remain {remained}%</span>
				<span>Leave {100 - remained}%</span>
			</p>
		</div>
	);
}

/** Ten pupils, coloured in up to the share who passed. */
function Pupils({ share }: { share: number }) {
	return (
		<div>
			<Big>{Math.round(share)}%</Big>
			<svg aria-hidden viewBox="0 0 200 40" className="mt-4 w-full">
				<defs>
					<mask id="mosaic-share">
						<rect
							width={200}
							height={40}
							fill="white"
							fillOpacity={0.2}
						/>
						<rect width={2 * share} height={40} fill="white" />
					</mask>
				</defs>
				<g mask="url(#mosaic-share)" className="fill-emerald-600">
					{Array.from({ length: 10 }, (_, index) => (
						<g
							key={index}
							transform={`translate(${index * 20 + 10} 0)`}
						>
							<circle cy={8} r={6} />
							<path d="M-8 40V26A8 8 0 0 1 8 26V40Z" />
						</g>
					))}
				</g>
			</svg>
		</div>
	);
}

/** One place on every subject, each drawn the way that suits it. */
export default function PlaceMosaic({
	places,
}: {
	places: readonly PlaceProfile[];
}) {
	const [code, setCode] = useState(places[0].code);
	const place = places.find((one) => one.code === code) ?? places[0];
	return (
		<div className="min-w-0">
			<style>{`@keyframes mosaic-in{from{opacity:0;transform:translateY(10px) scale(.97)}}`}</style>
			<div
				role="group"
				aria-label="Choose a place"
				className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-900/10"
			>
				{places.map(({ code: each, name }) => (
					<button
						key={each}
						type="button"
						aria-pressed={each === place.code}
						onClick={() => setCode(each)}
						className={`-mb-px cursor-pointer border-b-2 pt-1 pb-2.5 text-[17px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
							each === place.code
								? "border-emerald-600 text-slate-900"
								: "border-transparent text-slate-500 hover:text-slate-900"
						}`}
					>
						{name}
					</button>
				))}
			</div>
			<ul
				key={place.code}
				aria-label={`Figures for ${place.name}`}
				className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4"
			>
				<Tile
					order={0}
					title="People"
					when="2011 to 2024"
					className="col-span-2 row-span-2"
				>
					<Population series={place.population} />
				</Tile>
				<Tile
					order={1}
					title="Average house price"
					when="1995 to 2023"
					className="col-span-2"
				>
					<HousePrice series={place.housePrice} />
				</Tile>
				<Tile
					order={2}
					title="Claiming unemployment benefits"
					when="Monthly, 2013 to 2026"
					className="col-span-2"
				>
					<Claimants series={place.claimants} />
				</Tile>
				<Tile order={3} title="Homes" when="2021 census">
					<Tenure tenure={place.tenure} />
				</Tile>
				<Tile order={4} title="Getting to work" when="2021 census">
					<Commute work={place.work} />
				</Tile>
				<Tile order={5} title="Life expectancy" when="2022 to 2024">
					<LifeExpectancy life={place.life} />
				</Tile>
				<Tile order={6} title="EU referendum" when="2016">
					<Referendum remain={place.remain} leave={place.leave} />
				</Tile>
				<Tile order={7} title="Full fibre" when="July 2025">
					<FullFibre share={place.fullFibre} />
				</Tile>
				<Tile order={8} title="Emissions a person" when="2005 to 2024">
					<Emissions series={place.emissions} />
				</Tile>
				<Tile
					order={9}
					title="Pass GCSE English and maths"
					when="2024/25"
				>
					<Pupils share={place.gcse} />
				</Tile>
				<Tile order={10} title="Public EV chargers" when="July 2026">
					<p className="text-[44px] leading-none font-semibold tracking-tighter text-slate-900 tabular-nums">
						{place.chargers}
					</p>
					<p className="mt-2 text-[12.5px] text-slate-500">
						{(
							(100_000 * place.chargers) /
							last(place.population)[1]
						).toFixed(0)}{" "}
						for every 100,000 people
					</p>
				</Tile>
			</ul>
		</div>
	);
}
