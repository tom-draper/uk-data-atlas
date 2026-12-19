import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { csvFields } from "@uk-data-atlas/artifacts";
import {
	findSheetPath,
	parseSharedStrings,
	sheetRows,
	sourceDir,
} from "@uk-data-atlas/datasets";
import type { CensusNationTable } from "./censusNationTables.ts";

/**
 * The data zones each nation's census files cover: the code pattern and how
 * many there are, so a file that is cut short or that holds another geography
 * is refused.
 */
export const CENSUS_NATION_AREAS = {
	scotland: { pattern: /^S01\d{6}$/, count: 7_392, boundaryYear: 2022 },
	"northern-ireland": {
		pattern: /^N20\d{6}$/,
		count: 3_780,
		boundaryYear: 2021,
	},
} as const;

export const censusNationGeography = (table: CensusNationTable) =>
	table.districts
		? {
				geography: "localAuthority" as const,
				pattern: /^N09\d{6}$/,
				count: 11,
				boundaryYear: 2021,
			}
		: {
				geography: "dataZone" as const,
				...CENSUS_NATION_AREAS[table.nation],
			};

const MAX_BUFFER = 512 * 1024 * 1024;

/** One file from inside a zip, which `unzip` streams without extracting. */
const unzipEntry = (archive: string, entry: string) =>
	execFileSync("unzip", ["-p", archive, entry], { maxBuffer: MAX_BUFFER });

const sorted = <Row extends [string, ...number[]]>(rows: Row[]) =>
	rows.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));

/**
 * A count as the nations publish it. Both apply statistical disclosure
 * control, and Scotland shows a count removed or nil as a dash. A dash is read
 * as zero: where a table gives a household and a communal figure, the two add
 * to the total in all but a handful of data zones, none of them short.
 */
const count = (text: string | undefined, where: string) => {
	const value = text?.trim();
	if (value === "-") return 0;
	const parsed = Number(value);
	if (
		value === undefined ||
		value === "" ||
		!Number.isInteger(parsed) ||
		parsed < 0
	)
		throw new Error(`${where}: ${JSON.stringify(text)} is not a count`);
	return parsed;
};

/**
 * Scotland's long-format CSV: a data zone code, one or more labels, then the
 * count. A row is found by its labels joined with `|`.
 */
export const scotlandRecords = (
	csv: string,
	table: CensusNationTable,
): [string, ...number[]][] => {
	const { pattern, count: expected } = CENSUS_NATION_AREAS.scotland;
	const wanted = new Map(
		table.categories.map(([, key], index) => [key, index]),
	);
	const labels = new Map<
		string,
		{ category: string; index: number | undefined }
	>();
	const byArea = new Map<string, number[]>();
	let start = csv.charCodeAt(0) === 0xfeff ? 1 : 0;
	while (start < csv.length) {
		const offset = start;
		const newline = csv.indexOf("\n", offset);
		const end = newline === -1 ? csv.length : newline;
		start = end + 1;
		if (!csv.startsWith('"S', offset)) continue;
		// The census mixes data zones with other geographies. Skip a
		// plainly quoted nine-character code from another geography.
		if (
			csv.startsWith('",', offset + 10) &&
			!csv.startsWith('"S01', offset) &&
			csv.indexOf('"', offset + 1) === offset + 10
		)
			continue;
		const lineEnd = newline !== -1 && csv[end - 1] === "\r" ? end - 1 : end;
		let code = csv.slice(offset + 1, offset + 10);
		let countText: string | undefined;
		let rawLabels: string | undefined;
		if (csv.startsWith('",', offset + 10) && pattern.test(code)) {
			const separator = csv.lastIndexOf(",", lineEnd - 1);
			if (separator >= offset + 12) {
				const tail = csv.slice(separator + 1, lineEnd);
				const unquoted =
					tail.startsWith('"') && tail.endsWith('"')
						? tail.slice(1, -1)
						: tail;
				if (!unquoted.includes('"') && tail !== '"') {
					rawLabels = csv.slice(offset + 12, separator);
					countText = unquoted;
				}
			}
		}
		let match = rawLabels === undefined ? undefined : labels.get(rawLabels);
		if (!match) {
			const fields = csvFields(csv.slice(offset, lineEnd));
			code = fields[0] ?? "";
			if (!pattern.test(code)) continue;
			const category = fields.slice(1, -1).join("|");
			match = { category, index: wanted.get(category) };
			// Learn only rows whose final field was split at the same place
			// as the general parser. The same label bytes recur at each area.
			if (
				rawLabels !== undefined &&
				countText === fields.at(-1) &&
				labels.size < 4_096
			)
				labels.set(rawLabels, match);
			countText = fields.at(-1);
		}
		const { category, index } = match;
		if (index === undefined) continue;
		let row = byArea.get(code);
		if (!row) byArea.set(code, (row = []));
		const where = `${table.dataset} ${code} ${category}`;
		if (row[index] !== undefined) throw new Error(`${where} repeats`);
		row[index] = count(countText, where);
	}
	return checked(table, byArea, expected);
};

const checked = (
	table: CensusNationTable,
	byArea: Map<string, number[]>,
	expected: number,
) => {
	if (byArea.size !== expected)
		throw new Error(
			`${table.dataset}: ${byArea.size} ${table.districts ? "districts" : "data zones"}, expected ${expected}`,
		);
	return sorted(
		[...byArea].map(([code, row]) => {
			for (const [index, [, key]] of table.categories.entries())
				if (row[index] === undefined)
					throw new Error(
						`${table.dataset} ${code}: no row for ${key}`,
					);
			return [code, ...row] as [string, ...number[]];
		}),
	);
};

/**
 * A Northern Ireland workbook's DZ or LGD sheet has a header and one row
 * per area. Workbooks that repeat the table as percentages have a second
 * header after the count rows.
 */
export const northernIrelandRecords = (
	rows: readonly (readonly string[])[],
	table: CensusNationTable,
): [string, ...number[]][] => {
	const { pattern, count: expected } = censusNationGeography(table);
	const header = rows.findIndex(
		(row) => row[1]?.trim().toLowerCase() === "geography code",
	);
	if (header === -1)
		throw new Error(`${table.dataset}: no heading row with Geography code`);
	const headings = rows[header]!.map((cell) =>
		cell.replace(/\s+/g, " ").trim(),
	);
	const columns = table.categories.map(([, key]) => {
		const column = headings.indexOf(key);
		if (column === -1)
			throw new Error(`${table.dataset}: no column ${key}`);
		return column;
	});
	const byArea = new Map<string, number[]>();
	for (const row of rows.slice(header + 1)) {
		const code = row[1]?.trim() ?? "";
		if (code.toLowerCase() === "geography code") break;
		if (!pattern.test(code)) continue;
		if (byArea.has(code))
			throw new Error(`${table.dataset}: ${code} repeats`);
		byArea.set(
			code,
			columns.map((column) =>
				count(
					row[column],
					`${table.dataset} ${code} ${headings[column]}`,
				),
			),
		);
	}
	return checked(table, byArea, expected);
};

/** The workbook's requested sheet as rows of text, read through `unzip`. */
const readWorkbookSheet = (workbook: Buffer, name: string) => {
	// `unzip` needs a file to open, and the workbook is one inside another zip.
	const directory = mkdtempSync(join(tmpdir(), "census-ni-"));
	try {
		const path = join(directory, "workbook.xlsx");
		writeFileSync(path, workbook);
		const part = (name: string) => unzipEntry(path, name).toString("utf8");
		const sheet = findSheetPath(
			part("xl/workbook.xml"),
			part("xl/_rels/workbook.xml.rels"),
			name,
		);
		return sheetRows(
			part(sheet),
			parseSharedStrings(part("xl/sharedStrings.xml")),
		);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
};

/**
 * A nation table's counts in area code order, one count per
 * category in the table's category order, with a fingerprint of the file they
 * came from. Not checked to add to the total: both nations apply statistical
 * disclosure control, so the cells need not.
 */
export const censusNationRecords = (
	repositoryRoot: string,
	table: CensusNationTable,
) => {
	const archive = join(
		repositoryRoot,
		"data/source",
		sourceDir(table.folder),
		table.archive,
	);
	const bytes = unzipEntry(archive, table.entry);
	return {
		fingerprint: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
		records:
			table.nation === "scotland"
				? scotlandRecords(bytes.toString("utf8"), table)
				: northernIrelandRecords(
						readWorkbookSheet(
							bytes,
							table.districts ? "LGD" : "DZ",
						),
						table,
					),
	};
};
