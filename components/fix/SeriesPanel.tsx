"use client";

import { useMemo, useState } from "react";
import type { Diagnosis } from "@/lib/fix/diagnose";
import { saveTable, type SourceFile } from "@/lib/fix/download";
import { seriesTable } from "@/lib/fix/series";
import type { FileFormat } from "@/lib/fix/spreadsheet";
import type { Table } from "@/lib/fix/table";
import { DownloadButtons, ToneIcon } from "./ui";

const count = (value: number) => value.toLocaleString("en-GB");
const rows = (value: number) => `${count(value)} row${value === 1 ? "" : "s"}`;

/**
 * For a file that spans years: every year's counts on the latest release's
 * areas, so years can be compared. Built from the check alone.
 */
export default function SeriesPanel({
	table,
	diagnosis,
	period,
	values,
	source,
}: {
	table: Table;
	diagnosis: Diagnosis;
	period: number;
	values: number[];
	source: SourceFile;
}) {
	const series = useMemo(
		() => seriesTable(table, diagnosis, period, values),
		[table, diagnosis, period, values],
	);
	const [error, setError] = useState<string | null>(null);

	async function download(format: FileFormat) {
		setError(null);
		try {
			await saveTable(source, series, "by-year", format);
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "The download failed.",
			);
		}
	}

	return (
		<div>
			<p className="text-[14px] text-slate-700">
				Puts every year on {diagnosis.latestLabel}, one row per year and
				area. Codes that merged are added together, so the years line
				up. Only counts that add up, such as people or households.
			</p>

			<ul className="mt-4 space-y-1.5">
				<li className="flex gap-2.5 text-[14px] text-slate-800">
					<ToneIcon tone="ok" />
					{rows(series.areas)} out
					{series.moved > 0 &&
						`, ${rows(series.moved)} moved from a retired code`}
				</li>
				{series.partial > 0 && (
					<li className="flex gap-2.5 text-[14px] text-slate-800">
						<ToneIcon tone="warn" />
						{rows(series.partial)} partial: a part split, has no
						number or was left out. The coverage column says which.
					</li>
				)}
				{series.leftOut.length > 0 && (
					<li className="flex gap-2.5 text-[14px] text-slate-800">
						<ToneIcon tone="warn" />
						<div>
							{rows(series.leftOut.length)} left out
							<details className="mt-1">
								<summary className="cursor-pointer text-[13px] text-slate-500 hover:text-slate-800">
									Show them
								</summary>
								<ul className="mt-1.5 space-y-0.5 text-[13px] text-slate-600">
									{series.leftOut
										.slice(0, 100)
										.map((item) => (
											<li key={item.line}>
												Line {item.line},{" "}
												{item.value || "blank"}:{" "}
												{item.reason}
											</li>
										))}
									{series.leftOut.length > 100 && (
										<li>
											And{" "}
											{count(series.leftOut.length - 100)}{" "}
											more.
										</li>
									)}
								</ul>
							</details>
						</div>
					</li>
				)}
			</ul>

			<div className="mt-4 flex flex-wrap items-center gap-3">
				<DownloadButtons
					format={source.format}
					label="Download by year"
					onDownload={download}
					disabled={series.areas === 0}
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
