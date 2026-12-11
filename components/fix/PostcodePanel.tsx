"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Card } from "@/components/docs/Page";
import type { Tone } from "@/lib/fix/diagnose";
import { saveTable, type SourceFile } from "@/lib/fix/download";
import {
	DEFAULT_POSTCODE_GEOGRAPHIES,
	MAX_POSTCODE_GEOGRAPHIES,
	POSTCODE_GEOGRAPHIES,
	lookupPostcodes,
	postcodeKey,
	postcodeTable,
	summarisePostcodes,
	type PostcodeLookup,
} from "@/lib/fix/postcodes";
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

const label = (geography: string) =>
	POSTCODE_GEOGRAPHIES.find((entry) => entry.id === geography)?.label ??
	geography;

/** Why a postcode was not placed in an area, in words. */
const PROBLEMS: Record<string, string> = {
	"no-match": "fall in none of its areas",
	"outside-coverage": "are outside the nations it covers",
	"geometry-unavailable":
		"couldn't be placed, as its boundaries aren't available to the API",
};

/**
 * Seconds the lookup should take. The API allows a burst, then a steady
 * rate, charging each batch for every geography it asks about.
 */
function estimateSeconds(postcodes: number, geographies: number) {
	const tokens = Math.ceil(postcodes / 100) * 5 * Math.max(1, geographies);
	return Math.max(0, tokens - 600) / 10;
}

/**
 * Finds the areas a column of postcodes falls in, adds them as columns, and
 * hands the file back or on to the area check.
 */
export default function PostcodePanel({
	table,
	initialColumn,
	source,
	onUse,
	disabled,
}: {
	table: Table;
	initialColumn: number;
	source: SourceFile;
	/** Carries on with the added columns, checking the given one. */
	onUse: (headers: string[], rows: string[][], area: number) => void;
	disabled?: boolean;
}) {
	const ids = { column: useId(), area: useId() };
	const [column, setColumn] = useState(initialColumn);
	const [geographies, setGeographies] = useState(
		DEFAULT_POSTCODE_GEOGRAPHIES,
	);
	const [names, setNames] = useState(true);
	const [status, setStatus] = useState(true);
	const [lookup, setLookup] = useState<PostcodeLookup | null>(null);
	const [lookupColumn, setLookupColumn] = useState(initialColumn);
	const [useGeography, setUseGeography] = useState<string>("");
	const [progress, setProgress] = useState("");
	const [error, setError] = useState<string | null>(null);
	const active = useRef<AbortController | null>(null);
	const busy = progress !== "";

	useEffect(() => () => active.current?.abort(), []);

	const distinct = useMemo(() => {
		const keys = new Set<string>();
		for (const row of table.rows) {
			const key = postcodeKey(row[column] ?? "");
			if (key) keys.add(key);
		}
		return keys.size;
	}, [table, column]);
	const seconds = estimateSeconds(distinct, geographies.length);

	function reset() {
		active.current?.abort();
		active.current = null;
		setLookup(null);
		setProgress("");
		setError(null);
	}

	async function run() {
		reset();
		const controller = new AbortController();
		active.current = controller;
		const chosen = POSTCODE_GEOGRAPHIES.map((entry) => entry.id).filter(
			(id) => geographies.includes(id),
		);
		setProgress("Looking up postcodes…");
		try {
			const found = await lookupPostcodes(
				table.rows.map((row) => row[column] ?? ""),
				chosen,
				controller.signal,
				(message) => {
					if (!controller.signal.aborted) setProgress(message);
				},
			);
			if (controller.signal.aborted) return;
			setLookup(found);
			setLookupColumn(column);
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
		() => lookup && summarisePostcodes(table, lookupColumn, lookup),
		[table, lookupColumn, lookup],
	);

	const lines: { tone: Tone; text: string }[] = [];
	if (summary) {
		lines.push({
			tone: summary.found ? "ok" : "error",
			text: `${rows(summary.found)} with a postcode we found`,
		});
		if (summary.terminated)
			lines.push({
				tone: "info",
				text: `${rows(summary.terminated)} with a postcode no longer in use, placed where it was`,
			});
		if (summary.notFound)
			lines.push({
				tone: "warn",
				text: `${rows(summary.notFound)} with a postcode that isn't in the ONS Postcode Directory`,
			});
		if (summary.notServed)
			lines.push({
				tone: "warn",
				text: `${rows(summary.notServed)} in Northern Ireland, whose postcodes we're not licensed to serve`,
			});
		if (summary.invalid)
			lines.push({
				tone: "warn",
				text: `${rows(summary.invalid)} that don't hold a full postcode`,
			});
		if (summary.blank)
			lines.push({
				tone: "info",
				text: `${rows(summary.blank)} with no postcode`,
			});
	}

	const output = () =>
		lookup && postcodeTable(table, lookupColumn, lookup, { names, status });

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

	const full = geographies.length >= MAX_POSTCODE_GEOGRAPHIES;

	return (
		<Card className="p-4 sm:p-5">
			<p className="text-[15px] text-slate-700">
				Your file has postcodes. Find the areas they fall in and add
				them as columns, then check, map or convert those areas.
			</p>

			<div className="mt-4 grid gap-5 sm:grid-cols-2">
				<div>
					<label htmlFor={ids.column} className={labelClass}>
						Postcode column
					</label>
					<select
						id={ids.column}
						className={selectClass}
						value={column}
						disabled={disabled || busy}
						onChange={(event) => {
							reset();
							setColumn(Number(event.target.value));
						}}
					>
						{table.headers.map((header, index) => (
							<option key={index} value={index}>
								{header || `Column ${index + 1}`}
							</option>
						))}
					</select>
					<p className="mt-1 text-[12px] text-slate-500">
						{count(distinct)} different postcode
						{distinct === 1 ? "" : "s"}
						{seconds > 30 &&
							`, about ${Math.ceil(seconds / 60)} minute${seconds > 60 ? "s" : ""} to look up`}
						.
					</p>
				</div>

				<fieldset className="space-y-2">
					<legend className={labelClass}>
						Areas to add, up to {MAX_POSTCODE_GEOGRAPHIES}
					</legend>
					{POSTCODE_GEOGRAPHIES.map((entry) => {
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
				<Check
					checked={status}
					onChange={setStatus}
					hint="Says whether each postcode was found, or why not."
				>
					A{" "}
					<code className="font-mono text-[12px]">
						postcode_status
					</code>{" "}
					column
				</Check>
			</fieldset>

			<div className="mt-5 flex flex-wrap items-center gap-3">
				<Button
					variant={lookup ? "secondary" : "primary"}
					onClick={run}
					disabled={
						disabled ||
						busy ||
						distinct === 0 ||
						geographies.length === 0
					}
				>
					{busy
						? "Finding areas…"
						: lookup
							? "Find again"
							: "Find areas"}
				</Button>
				{busy && <Button onClick={reset}>Stop</Button>}
				<span role="status" className="text-[13px] text-slate-600">
					{progress}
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

			{lookup && summary && (
				<div className="mt-6 border-t border-slate-900/10 pt-5">
					<ul className="space-y-1.5">
						{lines.map((line) => (
							<li
								key={line.text}
								className="flex gap-2.5 text-[14px] text-slate-800"
							>
								<ToneIcon tone={line.tone} />
								{line.text}
							</li>
						))}
					</ul>

					{summary.found > 0 && (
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
												{label(entry.geography)}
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
							disabled={summary.found === 0}
						/>
					</div>

					{summary.found > 0 && (
						<div className="mt-5 flex flex-wrap items-end gap-3">
							<div className="min-w-[220px]">
								<label
									htmlFor={ids.area}
									className={labelClass}
								>
									Carry on with
								</label>
								<select
									id={ids.area}
									className={selectClass}
									value={useGeography}
									onChange={(event) =>
										setUseGeography(event.target.value)
									}
								>
									{lookup.geographies.map((geography) => (
										<option
											key={geography}
											value={geography}
										>
											{label(geography)}
										</option>
									))}
								</select>
							</div>
							<Button onClick={carryOn} disabled={disabled}>
								Check and map these areas
							</Button>
						</div>
					)}

					{lookup.source && (
						<p className="mt-5 text-[12px] text-slate-500">
							From the {lookup.source.title}.{" "}
							{lookup.source.attribution.join(". ")}.
						</p>
					)}
				</div>
			)}
		</Card>
	);
}
