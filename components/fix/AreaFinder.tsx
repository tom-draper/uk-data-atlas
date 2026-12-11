"use client";

import {
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { Card } from "@/components/docs/Page";
import { saveTable, type SourceFile } from "@/lib/fix/download";
import {
	AREA_GEOGRAPHIES,
	DEFAULT_AREA_GEOGRAPHIES,
	MAX_AREA_GEOGRAPHIES,
	areaTable,
	geographyLabel,
	summariseAreas,
	type PlacedRow,
} from "@/lib/fix/locate";
import type { FileFormat } from "@/lib/fix/spreadsheet";
import type { Table } from "@/lib/fix/table";
import {
	Button,
	Check,
	DownloadButtons,
	labelClass,
	selectClass,
	ToneIcon,
} from "./ui";

const count = (value: number) => value.toLocaleString("en-GB");
const rows = (value: number) => `${count(value)} row${value === 1 ? "" : "s"}`;

/** Why a row was not placed in an area, in words. */
const PROBLEMS: Record<string, string> = {
	"no-match": "fall in none of its areas",
	"outside-coverage": "are outside the nations it covers",
	"geometry-unavailable":
		"couldn't be placed, as its boundaries aren't available to the API",
};

/** What a lookup found for each row of the table. */
export interface FoundAreas {
	geographies: string[];
	placed: PlacedRow[];
	/** Where the locations came from, if it must be credited. */
	credit?: string;
}

/**
 * Finds the areas each row's location falls in, adds them as columns, and
 * hands the file back or on to the area check. Its owner picks the input
 * columns and does the lookup.
 */
export default function AreaFinder({
	table,
	source,
	onUse,
	disabled,
	intro,
	inputs,
	inputKey,
	ready,
	estimate,
	find,
	statusHeader,
	statusHint,
}: {
	table: Table;
	source: SourceFile;
	/** Carries on with the added columns, checking the given one. */
	onUse: (headers: string[], rows: string[][], area: number) => void;
	disabled?: boolean;
	intro: ReactNode;
	/** The input column pickers, disabled while a lookup runs. */
	inputs: (busy: boolean) => ReactNode;
	/** Changes when the inputs do, clearing what was found. */
	inputKey: string;
	/** Whether there is anything to look up. */
	ready: boolean;
	/** Seconds the lookup should take, for this many geographies. */
	estimate: (geographies: number) => number;
	find: (
		geographies: string[],
		signal: AbortSignal,
		onProgress: (message: string) => void,
	) => Promise<FoundAreas>;
	statusHeader: string;
	statusHint: string;
}) {
	const areaId = useId();
	const [geographies, setGeographies] = useState(DEFAULT_AREA_GEOGRAPHIES);
	const [names, setNames] = useState(true);
	const [status, setStatus] = useState(true);
	const [found, setFound] = useState<FoundAreas | null>(null);
	const [useGeography, setUseGeography] = useState("");
	const [progress, setProgress] = useState("");
	const [error, setError] = useState<string | null>(null);
	const active = useRef<AbortController | null>(null);
	const busy = progress !== "";

	function reset() {
		active.current?.abort();
		active.current = null;
		setFound(null);
		setProgress("");
		setError(null);
	}

	useEffect(() => reset, [inputKey]);

	const seconds = estimate(geographies.length);

	async function run() {
		reset();
		const controller = new AbortController();
		active.current = controller;
		const chosen = AREA_GEOGRAPHIES.map((entry) => entry.id).filter((id) =>
			geographies.includes(id),
		);
		setProgress("Finding areas…");
		try {
			const result = await find(chosen, controller.signal, (message) => {
				if (!controller.signal.aborted) setProgress(message);
			});
			if (controller.signal.aborted) return;
			setFound(result);
			setUseGeography(chosen[0] ?? "");
		} catch (caught) {
			if (controller.signal.aborted) return;
			setError((caught as Error).message);
		} finally {
			if (active.current === controller) {
				active.current = null;
				setProgress("");
			}
		}
	}

	const summary = useMemo(
		() => found && summariseAreas(found.placed, found.geographies),
		[found],
	);

	const output = () =>
		found &&
		areaTable(table, found.placed, found.geographies, {
			names,
			status,
			statusHeader,
		});

	async function download(format: FileFormat) {
		const added = output();
		if (!added) return;
		try {
			await saveTable(source, added, "areas", format);
		} catch (caught) {
			setError((caught as Error).message);
		}
	}

	function carryOn() {
		const added = output();
		const area = added?.codeColumns[useGeography];
		if (added && area !== undefined) onUse(added.headers, added.rows, area);
	}

	const full = geographies.length >= MAX_AREA_GEOGRAPHIES;

	return (
		<Card className="p-4 sm:p-5">
			<p className="text-[15px] text-slate-700">{intro}</p>

			<div className="mt-4 grid gap-5 sm:grid-cols-2">
				<div className="space-y-4">{inputs(disabled || busy)}</div>

				<fieldset className="space-y-2">
					<legend className={labelClass}>
						Areas to add, up to {MAX_AREA_GEOGRAPHIES}
					</legend>
					{AREA_GEOGRAPHIES.map((entry) => {
						const checked = geographies.includes(entry.id);
						return (
							<Check
								key={entry.id}
								checked={checked}
								onChange={(on) => {
									if (busy || (on && full)) return;
									reset();
									setGeographies((current) =>
										on
											? [...current, entry.id]
											: current.filter(
													(id) => id !== entry.id,
												),
									);
								}}
							>
								<span
									className={
										!checked && full ? "text-slate-400" : ""
									}
								>
									{entry.label}
								</span>
							</Check>
						);
					})}
				</fieldset>
			</div>

			<fieldset className="mt-5 space-y-2">
				<legend className={labelClass}>Also add</legend>
				<Check checked={names} onChange={setNames}>
					Area names, beside each code
				</Check>
				<Check checked={status} onChange={setStatus} hint={statusHint}>
					A{" "}
					<code className="font-mono text-[12px]">
						{statusHeader}
					</code>{" "}
					column
				</Check>
			</fieldset>

			<div className="mt-5 flex flex-wrap items-center gap-3">
				<Button
					variant={found ? "secondary" : "primary"}
					onClick={run}
					disabled={
						disabled || busy || !ready || geographies.length === 0
					}
				>
					{busy
						? "Finding areas…"
						: found
							? "Find again"
							: "Find areas"}
				</Button>
				{busy && <Button onClick={reset}>Stop</Button>}
				<span role="status" className="text-[13px] text-slate-600">
					{progress ||
						(ready &&
							seconds > 30 &&
							`About ${Math.ceil(seconds / 60)} minute${seconds > 60 ? "s" : ""} to look up.`)}
				</span>
			</div>

			{error && (
				<p
					role="alert"
					className="mt-3 rounded-md border border-rose-600/20 bg-rose-50 px-3 py-2 text-[14px] text-rose-800"
				>
					<strong className="font-semibold">Problem: </strong>
					{error}
				</p>
			)}

			{found && summary && (
				<div className="mt-6 border-t border-slate-900/10 pt-5">
					<ul className="space-y-1.5">
						{summary.outcomes.map(({ outcome, rows: total }) => (
							<li
								key={outcome.text}
								className="flex gap-2.5 text-[14px] text-slate-800"
							>
								<ToneIcon tone={outcome.tone} />
								{`${rows(total)} ${outcome.text}`}
							</li>
						))}
						{summary.placed === 0 && (
							<li className="flex gap-2.5 text-[14px] text-slate-800">
								<ToneIcon tone="error" />
								No rows could be placed.
							</li>
						)}
					</ul>

					{summary.placed > 0 && (
						<ul className="mt-4 space-y-1.5">
							{summary.geographies.map((entry) => {
								const problems = Object.entries(entry.problems);
								return (
									<li
										key={entry.geography}
										className="flex gap-2.5 text-[14px] text-slate-800"
									>
										<ToneIcon
											tone={
												entry.matched === 0
													? "error"
													: problems.length
														? "warn"
														: "ok"
											}
										/>
										<span>
											<strong className="font-semibold">
												{geographyLabel(
													entry.geography,
												)}
											</strong>
											: {rows(entry.matched)} placed
											{problems.map(
												([problem, total]) =>
													`; ${count(total)} ${PROBLEMS[problem] ?? `not placed (${problem})`}`,
											)}
										</span>
									</li>
								);
							})}
						</ul>
					)}

					<div className="mt-5 flex flex-wrap items-center gap-3">
						<DownloadButtons
							format={source.format}
							label="Download with areas"
							onDownload={download}
							disabled={summary.placed === 0}
						/>
					</div>

					{summary.placed > 0 && (
						<div className="mt-5 flex flex-wrap items-end gap-3">
							<div className="min-w-[220px]">
								<label htmlFor={areaId} className={labelClass}>
									Carry on with
								</label>
								<select
									id={areaId}
									className={selectClass}
									value={useGeography}
									onChange={(event) =>
										setUseGeography(event.target.value)
									}
								>
									{found.geographies.map((geography) => (
										<option
											key={geography}
											value={geography}
										>
											{geographyLabel(geography)}
										</option>
									))}
								</select>
							</div>
							<Button onClick={carryOn} disabled={disabled}>
								Check and map these areas
							</Button>
						</div>
					)}

					{found.credit && (
						<p className="mt-5 text-[12px] text-slate-500">
							{found.credit}
						</p>
					)}
				</div>
			)}
		</Card>
	);
}
