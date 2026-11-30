import Papa from "papaparse";
import { detectHeaderRow } from "@/lib/data/custom/csv";

/**
 * Rows read from one file. Larger files are cut here and told so. It is
 * more than twice Great Britain's LSOAs and data zones (about 42,000), and
 * a check of that many still fits the API's 8 MB request limit.
 */
export const ROW_LIMIT = 100_000;

export interface Table {
	headers: string[];
	rows: string[][];
	/** One-based source line or worksheet row for each data row. */
	sourceLines: number[];
	/** Data rows beyond the limit that were left out. */
	droppedRows: number;
	/** Lines above the header, such as a title or notes, that were skipped. */
	skippedLines: number;
}

export interface ParsedTable extends Table {
	/** Index among non-empty rows, or null when the first row is data. */
	headerRow: number | null;
	headerOptions: string[][];
}

interface TableLines {
	rows: string[][];
	sourceLines: readonly number[];
	extraRows?: number;
}

const looksLikeCode = (value: string) => /^[A-Za-z]\d{4,}$/.test(value.trim());

/**
 * Reads CSV, or tab-separated text pasted from a spreadsheet, keeping every
 * cell exactly as written so a download gives the same values back.
 */
export function parseTableLines(text: string): TableLines {
	const input = text.replace(/^\uFEFF/, "");
	// Detect the delimiter without letting blank records skew the guess.
	const { delimiter } = Papa.parse<string[]>(input, {
		skipEmptyLines: "greedy",
		preview: 1,
	}).meta;
	const rows: string[][] = [];
	const sourceLines: number[] = [];
	const lineBreak = /\r\n|\r|\n/g;
	let nextBreak = lineBreak.exec(input);
	let line = 1;
	Papa.parse<string[]>(input, {
		delimiter,
		step: ({ data, meta }) => {
			if (data.some((cell) => cell.trim())) {
				rows.push(data);
				sourceLines.push(line);
			}
			// Count physical line breaks, including those inside quoted cells.
			while (nextBreak && nextBreak.index < meta.cursor) {
				line++;
				nextBreak = lineBreak.exec(input);
			}
		},
	});
	return { rows, sourceLines };
}

export function readTable(text: string): Table {
	return tableFromLines(parseTableLines(text));
}

/**
 * Finds the header in lines of cells, whether from a CSV or a sheet, and
 * squares the rows up beneath it. A pasted column with no header gets one,
 * so its first value is not lost. `extraRows` is rows already left out.
 */
export function tableFromLines(
	{ rows: all, sourceLines, extraRows = 0 }: TableLines,
	headerOverride?: number | null,
): ParsedTable {
	const lines: string[][] = [];
	const lineNumbers: number[] = [];
	all.forEach((row, index) => {
		if (row.some((cell) => cell.trim())) {
			lines.push(row);
			lineNumbers.push(sourceLines[index]);
		}
	});
	if (lines.length === 0)
		return {
			headerRow: null,
			headerOptions: [],
			headers: [],
			rows: [],
			sourceLines: [],
			droppedRows: extraRows,
			skippedLines: 0,
		};

	let headerRow = headerOverride;
	if (headerRow === undefined) {
		headerRow = detectHeaderRow(lines);
		const header = lines[headerRow];
		if (header.length === 1 && looksLikeCode(header[0])) headerRow = null;
	}
	const headers = headerRow === null ? [] : lines[headerRow];
	const start = headerRow === null ? 0 : headerRow + 1;
	const body = lines.slice(start);

	// A loop, not Math.max(...), which fails on very long tables.
	let width = headers.length;
	for (const row of body) if (row.length > width) width = row.length;
	const named = Array.from(
		{ length: width },
		(_, index) =>
			headers[index]?.trim() ||
			(headerRow === null && width === 1
				? "area"
				: `column ${index + 1}`),
	);
	const kept = Math.min(body.length, ROW_LIMIT);
	const rows: string[][] = new Array(kept);
	for (let i = 0; i < kept; i++) {
		const row = body[i];
		rows[i] =
			row.length === width
				? row
				: Array.from({ length: width }, (_, index) => row[index] ?? "");
	}

	return {
		headerRow,
		headerOptions: lines.slice(0, 20),
		headers: named,
		rows,
		sourceLines: lineNumbers.slice(start, start + kept),
		droppedRows: body.length - kept + extraRows,
		skippedLines: headerRow ?? 0,
	};
}

/** Writes a table back out as CSV. */
export function writeCsv(headers: string[], rows: string[][]): string {
	return `${Papa.unparse({ fields: headers, data: rows }, { newline: "\n" })}\n`;
}

/** A column header that does not clash with the ones already present. */
export function freeHeader(headers: string[], wanted: string): string {
	if (!headers.includes(wanted)) return wanted;
	let suffix = 2;
	while (headers.includes(`${wanted}_${suffix}`)) suffix++;
	return `${wanted}_${suffix}`;
}
