"use client";

import { useId, useMemo, useState } from "react";
import { POSTCODE_BATCH } from "@/lib/fix/api";
import type { SourceFile } from "@/lib/fix/download";
import { estimateSeconds } from "@/lib/fix/locate";
import {
	POSTCODE_BATCH_COST,
	lookupPostcodes,
	placePostcodes,
	postcodeKey,
} from "@/lib/fix/postcodes";
import type { Table } from "@/lib/fix/table";
import AreaFinder from "./AreaFinder";
import { labelClass, selectClass } from "./ui";

/** Finds the areas a column of postcodes falls in. */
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
	const columnId = useId();
	const [column, setColumn] = useState(initialColumn);

	const distinct = useMemo(() => {
		const keys = new Set<string>();
		for (const row of table.rows) {
			const key = postcodeKey(row[column] ?? "");
			if (key) keys.add(key);
		}
		return keys.size;
	}, [table, column]);

	return (
		<AreaFinder
			table={table}
			source={source}
			onUse={onUse}
			disabled={disabled}
			intro="Your file has postcodes. Find the areas they fall in and add them as columns, then check, map or convert those areas."
			inputKey={String(column)}
			ready={distinct > 0}
			estimate={(geographies) =>
				estimateSeconds(
					distinct,
					POSTCODE_BATCH,
					POSTCODE_BATCH_COST * Math.max(1, geographies),
				)
			}
			find={async (geographies, signal, onProgress) => {
				const lookup = await lookupPostcodes(
					table.rows.map((row) => row[column] ?? ""),
					geographies,
					signal,
					onProgress,
				);
				return {
					geographies,
					placed: placePostcodes(table, column, lookup),
					credit: lookup.source
						? `From the ${lookup.source.title}. ${lookup.source.attribution.join(". ")}.`
						: undefined,
				};
			}}
			statusHeader="postcode_status"
			statusHint="Says whether each postcode was found, or why not."
			inputs={(busy) => (
				<div>
					<label htmlFor={columnId} className={labelClass}>
						Postcode column
					</label>
					<select
						id={columnId}
						className={selectClass}
						value={column}
						disabled={busy}
						onChange={(event) =>
							setColumn(Number(event.target.value))
						}
					>
						{table.headers.map((header, index) => (
							<option key={index} value={index}>
								{header || `Column ${index + 1}`}
							</option>
						))}
					</select>
					<p className="mt-1 text-[12px] text-slate-500">
						{distinct.toLocaleString("en-GB")} different postcode
						{distinct === 1 ? "" : "s"}.
					</p>
				</div>
			)}
		/>
	);
}
