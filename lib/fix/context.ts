import type { Diagnosis } from "./diagnose";
import { freeHeader, type Table } from "./table";
import type { Measure, MeasureRecord, ReleaseRef } from "./types";

/**
 * Adds published figures, such as population or deprivation, beside the
 * user's own columns. Values are read from `/data` for the measure's
 * partition at the file's geography and joined by area code. Nothing is
 * converted: an area whose code the measure is not published on is left
 * blank, and the panel says how many.
 */

export interface ContextSeries {
	/** Unique within the choices, for a select. */
	key: string;
	measure: string;
	measureLabel: string;
	label: string;
	unit?: string;
	dimensions: Record<string, string>;
	/** Each period published at the geography, with the code year to ask for. */
	periods: { period: string; codeYear: number }[];
}

const yearOf = (release: string) => Number(release.slice(0, 4));

/**
 * Every series published at the file's geography. Where a period is
 * published on several code years, the one nearest the file's release is
 * asked for, as most of its codes will be the same.
 */
export function contextChoices(
	all: Measure[],
	release: ReleaseRef,
): ContextSeries[] {
	const year = yearOf(release.boundaryRelease);
	const choices: ContextSeries[] = [];
	for (const measure of all)
		for (const series of measure.series) {
			const best = new Map<string, number>();
			for (const source of series.sources) {
				const { type, codeYear } = source.sourceGeography;
				if (type !== release.geography || codeYear === undefined)
					continue;
				for (const period of source.periods) {
					const held = best.get(period);
					if (
						held === undefined ||
						Math.abs(codeYear - year) < Math.abs(held - year)
					)
						best.set(period, codeYear);
				}
			}
			if (best.size === 0) continue;
			const members = Object.entries(series.dimensions);
			choices.push({
				key: [measure.id, ...members.map(([d, m]) => `${d}=${m}`)].join(
					"&",
				),
				measure: measure.id,
				measureLabel: measure.label,
				label: members.length > 0 ? series.label : measure.label,
				unit: measure.unit,
				dimensions: series.dimensions,
				periods: [...best]
					.map(([period, codeYear]) => ({ period, codeYear }))
					.sort((a, b) =>
						b.period.localeCompare(a.period, "en", {
							numeric: true,
						}),
					),
			});
		}
	return choices.sort((a, b) => a.label.localeCompare(b.label));
}

/** The query that reads one series' values for one period. */
export function contextQuery(
	series: ContextSeries,
	period: string,
	release: ReleaseRef,
): Record<string, string> {
	const codeYear = series.periods.find((p) => p.period === period)?.codeYear;
	return {
		...series.dimensions,
		geography: release.geography,
		codeYear: String(codeYear ?? yearOf(release.boundaryRelease)),
		period,
	};
}

export interface ContextColumn {
	header: string;
	/** One cell per table row. */
	cells: string[];
	/** Matched rows given a value. */
	found: number;
	/** Matched rows whose code has no value in the measure. */
	missing: number;
	codeYear: string;
}

const cellOf = (value: unknown) =>
	value === null || value === undefined ? "" : String(value);

/** One measure's values, by each matched row's code. */
export function contextColumn(
	table: Table,
	diagnosis: Diagnosis,
	records: MeasureRecord[],
	header: string,
	codeYear: string,
): ContextColumn {
	const byCode = new Map(
		records.map((record) => [record.areaCode, cellOf(record.value)]),
	);
	const cells = table.rows.map(() => "");
	let found = 0;
	let missing = 0;
	for (const result of diagnosis.results) {
		const matched =
			result.status === "valid" || result.status === "matched";
		if (!matched || !result.area) continue;
		const value = byCode.get(result.area.code);
		if (value === undefined || value === "") {
			missing++;
			continue;
		}
		cells[result.row] = value;
		found++;
	}
	return { header, cells, found, missing, codeYear };
}

/** A header for a series and period, such as "population_2024". */
export function contextHeader(series: ContextSeries, period: string): string {
	const members = Object.values(series.dimensions);
	return [series.measure, ...members, period]
		.join("_")
		.replace(/[^A-Za-z0-9]+/g, "_")
		.toLowerCase();
}

/** The user's table with the added columns at the end. */
export function withContext(
	table: Table,
	columns: ContextColumn[],
): { headers: string[]; rows: string[][] } {
	const headers = [...table.headers];
	for (const column of columns)
		headers.push(freeHeader(headers, column.header));
	return {
		headers,
		rows: table.rows.map((row, i) => [
			...table.headers.map((_, j) => row[j] ?? ""),
			...columns.map((column) => column.cells[i]),
		]),
	};
}
