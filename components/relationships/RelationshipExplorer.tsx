"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useId, useMemo } from "react";
import { ArrowLeftRight, ChevronDown } from "lucide-react";
import {
	figureOf,
	isMeasureId,
	measureOf,
	MEASURE_GROUPS,
	SUGGESTIONS,
	type CouncilRow,
	type MeasureId,
} from "@/lib/relationships/measures";
import {
	describe,
	relate,
	strengthOf,
	type Point,
} from "@/lib/relationships/relate";
import {
	DEFAULT_VIEW,
	readView,
	viewQuery,
	withMeasure,
	type View,
} from "@/lib/relationships/view";
import CouncilSearch from "./CouncilSearch";
import ScatterPlot from "./ScatterPlot";
import { GLASS } from "./style";

type Region = { id: string; label: string };
type Source = { label: string; href: string };

type ExplorerProps = {
	councils: readonly CouncilRow[];
	regions: readonly Region[];
	/** The page of each dataset the measures come from, by id. */
	sources: Readonly<Record<string, Source>>;
};

const LISTED = 5;
const NATIONS = new Set(["wales", "scotland", "northern-ireland"]);

function MeasurePicker({
	label,
	value,
	onChange,
}: {
	label: string;
	value: MeasureId;
	onChange: (id: MeasureId) => void;
}) {
	const id = useId();
	return (
		<div className="min-w-0">
			<label
				htmlFor={id}
				className="mb-1.5 block text-[13px] text-slate-600"
			>
				{label}
			</label>
			<div className="relative">
				<select
					id={id}
					value={value}
					onChange={({ target }) => {
						if (isMeasureId(target.value)) onChange(target.value);
					}}
					className={`h-[48px] w-full cursor-pointer appearance-none truncate rounded-xl pr-10 pl-4 text-[15px] font-medium text-slate-900 outline-none focus-visible:border-slate-400 ${GLASS}`}
				>
					{MEASURE_GROUPS.map(({ label, measures }) => (
						<optgroup
							key={label}
							label={label}
							className="bg-white text-slate-900"
						>
							{measures.map((measure) => (
								<option key={measure.id} value={measure.id}>
									{measure.label}
								</option>
							))}
						</optgroup>
					))}
				</select>
				<ChevronDown
					aria-hidden
					className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-slate-500"
				/>
			</div>
		</div>
	);
}

function PillButton({
	pressed,
	onClick,
	children,
}: {
	pressed: boolean;
	onClick: () => void;
	children: string;
}) {
	return (
		<button
			type="button"
			aria-pressed={pressed}
			onClick={onClick}
			className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-[14px] transition-colors ${
				pressed
					? "border-[#257de0]/45 bg-[#257de0]/12 font-medium text-slate-900"
					: "border-slate-900/10 bg-white/60 text-slate-700 hover:border-slate-900/25"
			}`}
		>
			{children}
		</button>
	);
}

/** The councils furthest from the line on one side. */
function Exceptions({
	title,
	points,
	measure,
	onPick,
}: {
	title: string;
	points: readonly Point[];
	measure: MeasureId;
	onPick: (council: string) => void;
}) {
	const { format } = measureOf(measure);
	return (
		<section className={`rounded-2xl p-4 sm:px-5 ${GLASS}`}>
			<h2 className="mb-2 text-[15px] font-semibold text-slate-900">
				{title}
			</h2>
			<ul>
				{points.map(({ council }) => (
					<li
						key={council[0]}
						className="border-t border-slate-900/8"
					>
						<button
							type="button"
							onClick={() => onPick(council[0])}
							className="group flex w-full cursor-pointer justify-between gap-3 py-2 text-left text-[14px] text-slate-900"
						>
							<span className="group-hover:underline">
								{council[1]}
							</span>
							<span className="shrink-0 text-slate-500 tabular-nums">
								{format(figureOf(council, measure)!)}
							</span>
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}

/** What the picked council's two figures are, or that it has none. */
function PickedCouncil({
	council,
	view: { x, y },
}: {
	council: CouncilRow;
	view: View;
}) {
	return (
		<div className="shrink-0 text-[13px] text-slate-500 sm:text-right">
			<Link
				href={`/places/${council[0]}`}
				className="link-underline text-[14px] font-medium text-slate-900"
			>
				{council[1]}
			</Link>
			{[y, x].map((id) => {
				const value = figureOf(council, id);
				const { label, format } = measureOf(id);
				return (
					<p key={id}>
						{label}{" "}
						<span className="font-medium text-slate-700 tabular-nums">
							{value === null ? "no figure" : format(value)}
						</span>
					</p>
				);
			})}
		</div>
	);
}

const listed = (names: readonly string[]) =>
	new Intl.ListFormat("en-GB", { type: "disjunction" }).format(names);

function Explorer({
	councils,
	regions,
	sources,
	view,
	onChange,
}: ExplorerProps & { view: View; onChange: (view: View) => void }) {
	const { x, y, region } = view;
	const relationship = useMemo(
		() => relate(councils, x, y),
		[councils, x, y],
	);
	const ranked = useMemo(
		() => relationship.points.toSorted((a, b) => b.above - a.above),
		[relationship],
	);
	const regionNames = useMemo(
		() => Object.fromEntries(regions.map(({ id, label }) => [id, label])),
		[regions],
	);
	const shown = new Set(relationship.points.map(({ council }) => council[2]));
	const missing = regions.filter(
		({ id }) => NATIONS.has(id) && !shown.has(id),
	);
	const picked = councils.find(([code]) => code === view.council);
	const xMeasure = measureOf(x);
	const yMeasure = measureOf(y);
	const strength = strengthOf(relationship.correlation);
	const correlation = `correlation ${relationship.correlation.toFixed(2).replace("-", "−")} across ${relationship.points.length} councils`;
	const pick = (council: string | undefined) =>
		onChange({ ...view, council });

	return (
		<div>
			<div className="flex flex-wrap gap-2">
				{SUGGESTIONS.map((pair) => (
					<PillButton
						key={pair.label}
						pressed={pair.x === x && pair.y === y}
						onClick={() =>
							onChange({ ...view, x: pair.x, y: pair.y })
						}
					>
						{pair.label}
					</PillButton>
				))}
			</div>

			<div className="mt-6 grid grid-cols-[1fr_48px] items-end gap-2.5 sm:grid-cols-[1fr_48px_1fr]">
				<MeasurePicker
					label="Up the side"
					value={y}
					onChange={(id) => onChange(withMeasure(view, "y", id))}
				/>
				<button
					type="button"
					aria-label="Swap the measures"
					onClick={() => onChange({ ...view, x: y, y: x })}
					className={`row-span-2 grid h-full cursor-pointer place-items-center self-end rounded-xl text-slate-600 hover:text-slate-900 sm:row-span-1 sm:h-[48px] ${GLASS}`}
				>
					<ArrowLeftRight
						aria-hidden
						className="size-[18px] max-sm:rotate-90"
					/>
				</button>
				<MeasurePicker
					label="Along the bottom"
					value={x}
					onChange={(id) => onChange(withMeasure(view, "x", id))}
				/>
			</div>

			<div className={`mt-4 rounded-2xl p-4 sm:p-6 ${GLASS}`}>
				<div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:gap-8">
					<div aria-live="polite">
						<h2 className="text-[19px] leading-snug font-semibold tracking-tight text-slate-900">
							{describe(
								xMeasure,
								yMeasure,
								relationship.correlation,
							)}
						</h2>
						<p className="mt-1 text-[13.5px] text-slate-500">
							{strength === "none"
								? correlation[0]!.toUpperCase() +
									correlation.slice(1)
								: `${strength[0]!.toUpperCase()}${strength.slice(1)} link, ${correlation}`}
						</p>
					</div>
					{picked && <PickedCouncil council={picked} view={view} />}
				</div>
				<ScatterPlot
					relationship={relationship}
					x={x}
					y={y}
					region={region}
					picked={view.council}
					regionNames={regionNames}
					onPick={pick}
				/>
			</div>

			<div className="mt-4 flex flex-col-reverse gap-4 lg:flex-row lg:items-start lg:justify-between">
				<div
					role="group"
					aria-label="Highlight a region"
					className="flex flex-wrap gap-2"
				>
					{regions
						.filter(({ id }) => shown.has(id))
						.map(({ id, label }) => (
							<PillButton
								key={id}
								pressed={id === region}
								onClick={() =>
									onChange({
										...view,
										region: id === region ? undefined : id,
									})
								}
							>
								{label}
							</PillButton>
						))}
				</div>
				<div className="w-full shrink-0 sm:w-[240px]">
					<CouncilSearch
						councils={councils}
						picked={picked}
						onPick={pick}
					/>
				</div>
			</div>

			<div className="mt-5 grid gap-4 sm:grid-cols-2">
				<Exceptions
					title="Higher than the pattern"
					points={ranked.slice(0, LISTED)}
					measure={y}
					onPick={pick}
				/>
				<Exceptions
					title="Lower than the pattern"
					points={ranked.slice(-LISTED).reverse()}
					measure={y}
					onPick={pick}
				/>
			</div>

			<p className="mt-5 max-w-[760px] text-[14px] leading-relaxed text-slate-500">
				Two measures moving together doesn&apos;t show that one causes
				the other.
				{missing.length > 0 &&
					` No figures for ${listed(missing.map(({ label }) => label))} in this pair.`}{" "}
				Figures from{" "}
				{[...new Set([yMeasure.dataset, xMeasure.dataset])].map(
					(dataset, index) => (
						<span key={dataset}>
							{index > 0 && " and "}
							<Link
								href={sources[dataset]!.href}
								className="link-underline text-slate-800"
							>
								{sources[dataset]!.label}
							</Link>
						</span>
					),
				)}
				.
			</p>
		</div>
	);
}

/** The explorer showing the view in the page's address. */
function AddressedExplorer(props: ExplorerProps) {
	const params = useSearchParams();
	const view = readView(params, {
		regions: new Set(props.regions.map(({ id }) => id)),
		councils: new Set(props.councils.map(([code]) => code)),
	});
	return (
		<Explorer
			{...props}
			view={view}
			onChange={(next) =>
				window.history.replaceState(
					null,
					"",
					`${window.location.pathname}${viewQuery(next)}`,
				)
			}
		/>
	);
}

export default function RelationshipExplorer(props: ExplorerProps) {
	return (
		<Suspense
			fallback={
				<Explorer {...props} view={DEFAULT_VIEW} onChange={() => {}} />
			}
		>
			<AddressedExplorer {...props} />
		</Suspense>
	);
}
