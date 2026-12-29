import type { ReactNode } from "react";
import { Card } from "@/components/docs/Page";
import {
	BELFAST_LINE,
	CAMBRIDGE,
	SOUTH_CAMBRIDGESHIRE,
} from "@/lib/download/correctionShapes";

/** "Published" or "Atlas", in the colour that side of a picture is drawn in. */
function Side({ atlas = false }: { atlas?: boolean }) {
	return (
		<span
			className={`text-[12px] font-medium ${atlas ? "text-emerald-700" : "text-slate-500"}`}
		>
			{atlas ? "Atlas" : "Published"}
		</span>
	);
}

/** The council drawn over Cambridge, then with Cambridge left out. */
function FilledHole() {
	return (
		<div className="grid w-full grid-cols-2 gap-4">
			{[false, true].map((atlas) => (
				<div key={String(atlas)} className="text-center">
					<svg
						aria-hidden
						viewBox="0 0 120 104"
						className="mx-auto h-[112px]"
					>
						<path
							d={
								atlas
									? SOUTH_CAMBRIDGESHIRE + CAMBRIDGE
									: SOUTH_CAMBRIDGESHIRE
							}
							fillRule="evenodd"
							className={
								atlas
									? "fill-emerald-600/25 stroke-emerald-700"
									: "fill-slate-400/40 stroke-slate-500"
							}
							strokeWidth={0.8}
						/>
						{!atlas && (
							<path
								d={CAMBRIDGE}
								className="fill-slate-500/50 stroke-slate-600"
								strokeWidth={0.8}
							/>
						)}
					</svg>
					<Side atlas={atlas} />
				</div>
			))}
		</div>
	);
}

/** The same line on the ground in both, about 67 m apart. */
function ShiftedLine() {
	return (
		<div className="w-full">
			<svg
				aria-hidden
				viewBox="0 0 220 73"
				className="block h-[112px] w-full"
			>
				<path
					d={BELFAST_LINE.published}
					className="fill-none stroke-slate-400"
					strokeWidth={1.1}
					strokeDasharray="3 2"
				/>
				<path
					d={BELFAST_LINE.atlas}
					className="fill-none stroke-emerald-600"
					strokeWidth={1.4}
				/>
				<path
					d="M4 60v3h18.3v-3"
					className="fill-none stroke-slate-500"
					strokeWidth={0.7}
				/>
				<text
					x={13.2}
					y={71}
					textAnchor="middle"
					className="fill-slate-500 text-[7px]"
				>
					100 m
				</text>
			</svg>
			<div className="flex justify-center gap-5">
				<span className="flex items-center gap-1.5">
					<span className="w-5 border-t-2 border-dashed border-slate-400" />
					<Side />
				</span>
				<span className="flex items-center gap-1.5">
					<span className="w-5 border-t-2 border-emerald-600" />
					<Side atlas />
				</span>
			</div>
		</div>
	);
}

/** Buckinghamshire and its four former districts, in unemployed people. */
const DISTRICTS = [
	{ name: "Aylesbury Vale", people: 3600 },
	{ name: "Wycombe", people: 3600 },
	{ name: "Chiltern", people: 1500 },
	{ name: "South Bucks", people: 1200 },
];
const COUNCIL = 10000;
const BOTH = COUNCIL + DISTRICTS.reduce((sum, { people }) => sum + people, 0);

function CountedOnce() {
	const width = (people: number) => ({ width: `${(100 * people) / BOTH}%` });
	return (
		<div className="grid w-full gap-4">
			<div>
				<div className="flex justify-between">
					<Side />
					<span className="text-[12px] text-slate-500 tabular-nums">
						{BOTH.toLocaleString("en-GB")} if added up
					</span>
				</div>
				<div className="mt-1.5 flex h-7 gap-[2px]">
					<span
						className="rounded-l bg-slate-500/60"
						style={width(COUNCIL)}
					/>
					{DISTRICTS.map(({ name, people }) => (
						<span
							key={name}
							className="bg-slate-400/45 last:rounded-r"
							style={width(people)}
						/>
					))}
				</div>
				<div className="mt-1 flex text-[11.5px] text-slate-500">
					<span style={width(COUNCIL)}>New council</span>
					<span>Its four old districts</span>
				</div>
			</div>
			<div>
				<div className="flex justify-between">
					<Side atlas />
					<span className="text-[12px] text-emerald-700 tabular-nums">
						{COUNCIL.toLocaleString("en-GB")}
					</span>
				</div>
				<div className="mt-1.5 h-7">
					<span
						className="block h-full rounded bg-emerald-600/60"
						style={width(COUNCIL)}
					/>
				</div>
			</div>
		</div>
	);
}

/** The offences with no council beside the figure they leave behind. */
function Unplaced() {
	return (
		<div className="grid w-full gap-4">
			<div>
				<div className="flex justify-between text-[12px] text-slate-500">
					<span>Kent, no council recorded</span>
					<span className="tabular-nums">68,563</span>
				</div>
				<span className="mt-1.5 block h-7 rounded bg-slate-400/45" />
			</div>
			<div className="grid grid-cols-2 gap-3">
				{[false, true].map((atlas) => (
					<div
						key={String(atlas)}
						className={`rounded-md border px-3 py-2 ${atlas ? "border-emerald-600/30 bg-emerald-600/[0.07]" : "border-slate-900/[0.08]"}`}
					>
						<Side atlas={atlas} />
						<p className="mt-0.5 flex justify-between text-[13px] text-slate-800">
							Maidstone
							<span className="font-medium tabular-nums">
								{atlas ? "No figure" : "33"}
							</span>
						</p>
					</div>
				))}
			</div>
		</div>
	);
}

/** Polling day falling before the published code existed. */
function CodeTimeline() {
	return (
		<div className="w-full">
			<div className="grid grid-cols-2 gap-3 text-center font-mono text-[13px]">
				<span className="rounded-md border border-emerald-600/30 bg-emerald-600/[0.07] py-2 text-emerald-800">
					E05004793
				</span>
				<span className="rounded-md border border-dashed border-slate-400 py-2 text-slate-500">
					E05013955
				</span>
			</div>
			<div className="grid grid-cols-2 text-center">
				<Side atlas />
				<Side />
			</div>
			<div className="relative mt-4 border-t-2 border-slate-300">
				<div className="grid grid-cols-2 text-center text-[12px]">
					{[
						["May 2021", "Polling day", "bg-emerald-600"],
						["Dec 2022", "New code in use", "bg-slate-400"],
					].map(([date, label, dot]) => (
						<span key={date} className="relative pt-2.5">
							<span
								className={`absolute -top-[6px] left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full ${dot}`}
							/>
							<span className="block font-medium text-slate-800">
								{date}
							</span>
							<span className="text-slate-500">{label}</span>
						</span>
					))}
				</div>
			</div>
		</div>
	);
}

/** One figure published twice, the earlier version struck through. */
function Revised() {
	return (
		<div className="grid w-full gap-1 text-center">
			<p className="text-[20px] text-slate-400 tabular-nums line-through">
				566,778
			</p>
			<span className="text-[12px] font-medium text-slate-500">
				First published
			</span>
			<p className="mt-2 text-[34px] leading-none font-semibold tracking-tight text-emerald-700 tabular-nums">
				569,103
			</p>
			<span className="text-[12px] font-medium text-emerald-700">
				Atlas, from the November 2025 revision
			</span>
		</div>
	);
}

/**
 * Six of the adjustments the build makes to published files. The handling is
 * in `packages/datasets`, `packages/geography` and `pipeline/src/catalog`,
 * beside the dataset or boundary release it belongs to.
 */
const CORRECTIONS: {
	source: string;
	title: string;
	text: string;
	picture: ReactNode;
}[] = [
	{
		source: "Council boundaries, 2018 and 2019",
		title: "Cambridge, no longer covered",
		text: "South Cambridgeshire surrounds Cambridge, but the file draws it over the city too. We cut Cambridge back out.",
		picture: <FilledHole />,
	},
	{
		source: "Constituency boundaries, 2017 to 2022",
		title: "Northern Ireland, realigned",
		text: "Six releases draw its constituencies up to 67 m too far east. We use the accurate 2016 lines, as the seats had not changed.",
		picture: <ShiftedLine />,
	},
	{
		source: "Unemployment, 2021",
		title: "Buckinghamshire, counted once",
		text: "The file lists the new council and the districts it replaced. We keep them apart, so adding up never counts anyone twice.",
		picture: <CountedOnce />,
	},
	{
		source: "Recorded crime, year to March 2026",
		title: "Kent offences without a council",
		text: "Thousands of Kent offences have no council, which makes Maidstone look almost crime free. We leave the affected councils blank.",
		picture: <Unplaced />,
	},
	{
		source: "Local elections, 2021",
		title: "Ward codes matched to their year",
		text: "Harpenden West is one of 11 wards listed under a code that came later. We use the code in force on polling day.",
		picture: <CodeTimeline />,
	},
	{
		source: "Neighbourhood population, mid-2022",
		title: "Manchester, on the latest estimate",
		text: "Mid-2022 was published twice. We use the revised figures, so 2022 lines up with the years after it.",
		picture: <Revised />,
	},
];

export default function Corrections() {
	return (
		<ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
			{CORRECTIONS.map(({ source, title, text, picture }) => (
				<li key={title}>
					<Card className="flex h-full flex-col overflow-hidden">
						<div className="flex h-[184px] items-center border-b border-slate-900/[0.07] px-5">
							{picture}
						</div>
						<div className="p-5">
							<p className="text-[12.5px] text-slate-500">
								{source}
							</p>
							<h3 className="mt-1 text-[16px] font-medium text-slate-900">
								{title}
							</h3>
							<p className="mt-2 text-[14px] leading-[1.55] text-slate-600">
								{text}
							</p>
						</div>
					</Card>
				</li>
			))}
		</ul>
	);
}
