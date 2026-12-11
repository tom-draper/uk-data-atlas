"use client";

import { useId, useMemo, useState } from "react";
import { POINT_BATCH } from "@/lib/fix/api";
import type { SourceFile } from "@/lib/fix/download";
import { estimateSeconds } from "@/lib/fix/locate";
import {
	COORDINATE_MODES,
	POINT_BATCH_COST,
	lookupPoints,
	placePoints,
	readPoint,
	type CoordinateColumns,
	type CoordinateMode,
} from "@/lib/fix/points";
import type { Table } from "@/lib/fix/table";
import AreaFinder from "./AreaFinder";
import { labelClass, selectClass } from "./ui";

const AXES: Record<CoordinateMode, string[]> = {
	lngLat: ["Longitude column", "Latitude column"],
	eastingNorthing: ["Easting column", "Northing column"],
	gridRef: ["Grid reference column"],
};

/** Finds the areas a file's coordinates fall in. */
export default function CoordinatePanel({
	table,
	initial,
	source,
	onUse,
	disabled,
}: {
	table: Table;
	initial: CoordinateColumns;
	source: SourceFile;
	/** Carries on with the added columns, checking the given one. */
	onUse: (headers: string[], rows: string[][], area: number) => void;
	disabled?: boolean;
}) {
	const ids = { mode: useId(), x: useId(), y: useId() };
	const [mode, setMode] = useState(initial.mode);
	const [x, setX] = useState(initial.x);
	const [y, setY] = useState(
		initial.y ?? Math.min(initial.x + 1, table.headers.length - 1),
	);
	const columns: CoordinateColumns =
		mode === "gridRef" ? { mode, x } : { mode, x, y };

	const distinct = useMemo(() => {
		const keys = new Set<string>();
		for (const row of table.rows) {
			const read = readPoint(row, { mode, x, y });
			if (read.kind === "point") keys.add(read.key);
		}
		return keys.size;
	}, [table, mode, x, y]);

	const columnSelect = (
		id: string,
		label: string,
		value: number,
		onChange: (value: number) => void,
		busy: boolean,
	) => (
		<div key={id}>
			<label htmlFor={id} className={labelClass}>
				{label}
			</label>
			<select
				id={id}
				className={selectClass}
				value={value}
				disabled={busy}
				onChange={(event) => onChange(Number(event.target.value))}
			>
				{table.headers.map((header, index) => (
					<option key={index} value={index}>
						{header || `Column ${index + 1}`}
					</option>
				))}
			</select>
		</div>
	);

	return (
		<AreaFinder
			table={table}
			source={source}
			onUse={onUse}
			disabled={disabled}
			intro="Your file has coordinates. Find the areas they fall in and add them as columns, then check, map or convert those areas."
			inputKey={`${mode}/${x}/${y}`}
			ready={distinct > 0}
			estimate={() =>
				estimateSeconds(distinct, POINT_BATCH, POINT_BATCH_COST)
			}
			find={async (geographies, signal, onProgress) => {
				const lookup = await lookupPoints(
					table,
					columns,
					geographies,
					signal,
					onProgress,
				);
				return { geographies, placed: placePoints(table, lookup) };
			}}
			statusHeader="location_status"
			statusHint="Says whether each location is in the UK, or why it wasn't looked up."
			inputs={(busy) => (
				<>
					<div>
						<label htmlFor={ids.mode} className={labelClass}>
							Coordinates given as
						</label>
						<select
							id={ids.mode}
							className={selectClass}
							value={mode}
							disabled={busy}
							onChange={(event) =>
								setMode(event.target.value as CoordinateMode)
							}
						>
							{COORDINATE_MODES.map((entry) => (
								<option key={entry.id} value={entry.id}>
									{entry.label}
								</option>
							))}
						</select>
					</div>
					{columnSelect(ids.x, AXES[mode][0], x, setX, busy)}
					{mode !== "gridRef" &&
						columnSelect(ids.y, AXES[mode][1], y, setY, busy)}
					<p className="text-[12px] text-slate-500">
						{distinct.toLocaleString("en-GB")} different location
						{distinct === 1 ? "" : "s"}.
					</p>
				</>
			)}
		/>
	);
}
