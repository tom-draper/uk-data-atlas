"use client";

import { useEffect, useMemo, useState } from "react";
import { measureRecords, measures } from "@/lib/fix/api";
import {
	contextChoices,
	contextColumn,
	contextHeader,
	contextQuery,
	withContext,
	type ContextColumn,
	type ContextSeries,
} from "@/lib/fix/context";
import type { Diagnosis } from "@/lib/fix/diagnose";
import { saveTable, type SourceFile } from "@/lib/fix/download";
import type { FileFormat } from "@/lib/fix/spreadsheet";
import type { Table } from "@/lib/fix/table";
import type { ReleaseRef } from "@/lib/fix/types";
import {
	Button,
	DownloadButtons,
	labelClass,
	selectClass,
	ToneIcon,
} from "./ui";

const count = (value: number) => value.toLocaleString("en-GB");
const areas = (value: number) =>
	`${count(value)} area${value === 1 ? "" : "s"}`;

/**
 * Published figures, such as population or deprivation, as new columns
 * beside the file's own, joined on each matched row's area code.
 */
export default function ContextPanel({
	table,
	diagnosis,
	release,
	source,
}: {
	table: Table;
	diagnosis: Diagnosis;
	release: ReleaseRef;
	source: SourceFile;
}) {
	const [choices, setChoices] = useState<ContextSeries[] | null>(null);
	const [key, setKey] = useState("");
	const [period, setPeriod] = useState("");
	const [columns, setColumns] = useState<ContextColumn[]>([]);
	const [status, setStatus] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let live = true;
		measures()
			.then((all) => {
				if (!live) return;
				const found = contextChoices(all, release);
				setChoices(found);
				if (found[0]) {
					setKey(found[0].key);
					setPeriod(found[0].periods[0]?.period ?? "");
				}
			})
			.catch((cause) => {
				if (live)
					setError(
						cause instanceof Error
							? cause.message
							: "The measures could not be read.",
					);
			});
		return () => {
			live = false;
		};
	}, [release]);

	const chosen = useMemo(
		() => choices?.find((choice) => choice.key === key) ?? null,
		[choices, key],
	);
	const groups = useMemo(() => {
		const byMeasure = new Map<string, ContextSeries[]>();
		for (const choice of choices ?? []) {
			const group = byMeasure.get(choice.measure) ?? [];
			group.push(choice);
			byMeasure.set(choice.measure, group);
		}
		return [...byMeasure.values()];
	}, [choices]);

	function choose(next: string) {
		setKey(next);
		const series = choices?.find((choice) => choice.key === next);
		setPeriod(series?.periods[0]?.period ?? "");
	}

	async function add() {
		if (!chosen || !period) return;
		setBusy(true);
		setError(null);
		setStatus("Reading values…");
		try {
			const query = contextQuery(chosen, period, release);
			const records = await measureRecords(
				chosen.measure,
				query,
				undefined,
				(read) => setStatus(`Read ${count(read)} values…`),
			);
			const column = contextColumn(
				table,
				diagnosis,
				records,
				contextHeader(chosen, period),
				query.codeYear,
			);
			setColumns((held) => [...held, column]);
			setStatus(null);
		} catch (cause) {
			setStatus(null);
			setError(
				cause instanceof Error
					? cause.message
					: "The values could not be read.",
			);
		} finally {
			setBusy(false);
		}
	}

	async function download(format: FileFormat) {
		setError(null);
		try {
			await saveTable(
				source,
				withContext(table, columns),
				"context",
				format,
			);
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "The download failed.",
			);
		}
	}

	const releaseYear = release.boundaryRelease.slice(0, 4);

	return (
		<div>
			<p className="text-[14px] text-slate-700">
				Adds published figures beside your columns, matched on each
				row&apos;s area code. Rows that did not match are left blank.
			</p>

			{choices === null && !error && (
				<p className="mt-4 text-[14px] text-slate-500">
					Reading the measures…
				</p>
			)}
			{choices?.length === 0 && (
				<p className="mt-4 text-[14px] text-slate-700">
					No measures are published at this geography yet.
				</p>
			)}

			{chosen && (
				<div className="mt-4 grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
					<div>
						<label
							htmlFor="fix-context-measure"
							className={labelClass}
						>
							Measure
						</label>
						<select
							id="fix-context-measure"
							className={selectClass}
							value={key}
							onChange={(event) => choose(event.target.value)}
						>
							{groups.map((group) =>
								group.length === 1 ? (
									<option
										key={group[0].key}
										value={group[0].key}
									>
										{group[0].label}
									</option>
								) : (
									<optgroup
										key={group[0].measure}
										label={group[0].measureLabel}
									>
										{group.map((choice) => (
											<option
												key={choice.key}
												value={choice.key}
											>
												{choice.label}
											</option>
										))}
									</optgroup>
								),
							)}
						</select>
					</div>
					<div>
						<label
							htmlFor="fix-context-period"
							className={labelClass}
						>
							Period
						</label>
						<select
							id="fix-context-period"
							className={selectClass}
							value={period}
							onChange={(event) => setPeriod(event.target.value)}
						>
							{chosen.periods.map((item) => (
								<option key={item.period} value={item.period}>
									{item.period}
								</option>
							))}
						</select>
					</div>
					<Button onClick={add} disabled={busy || !period}>
						Add column
					</Button>
				</div>
			)}

			{status && (
				<p role="status" className="mt-3 text-[13px] text-slate-500">
					{status}
				</p>
			)}

			{columns.length > 0 && (
				<ul className="mt-4 space-y-1.5">
					{columns.map((column, index) => (
						<li
							key={`${column.header}/${index}`}
							className="flex gap-2.5 text-[14px] text-slate-800"
						>
							<ToneIcon
								tone={column.missing > 0 ? "warn" : "ok"}
							/>
							<div className="flex-1">
								<code className="text-[13px]">
									{column.header}
								</code>
								: {areas(column.found)} filled
								{column.missing > 0 &&
									`, ${areas(column.missing)} with no value${
										column.codeYear !== releaseYear
											? `. The figures use ${column.codeYear} codes, so codes that changed since may be missing`
											: ""
									}`}
							</div>
							<button
								type="button"
								className="text-[13px] text-slate-500 hover:text-slate-900"
								onClick={() =>
									setColumns((held) =>
										held.filter((_, i) => i !== index),
									)
								}
							>
								Remove
							</button>
						</li>
					))}
				</ul>
			)}

			<div className="mt-4 flex flex-wrap items-center gap-3">
				<DownloadButtons
					format={source.format}
					label="Download with columns"
					onDownload={download}
					disabled={columns.length === 0}
				/>
				{error && (
					<span role="alert" className="text-[13px] text-red-700">
						{error}
					</span>
				)}
			</div>
		</div>
	);
}
