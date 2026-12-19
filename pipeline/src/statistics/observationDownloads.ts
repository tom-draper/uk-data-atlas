import type { ObservationDownload } from "@uk-data-atlas/catalogue/node";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { MeasureObservation } from "@uk-data-atlas/measures";

import {
	isMeasureTable,
	type MeasureTableArtifact,
	type BulkExport,
} from "@uk-data-atlas/catalogue/node";
import {
	createParquetEncoder,
	type ParquetColumn,
} from "@uk-data-atlas/artifacts";
import { sha256 } from "@uk-data-atlas/artifacts";

type DownloadArtifact =
	| { periods: Array<{ period: string; records: MeasureObservation[] }> }
	| MeasureTableArtifact;

const columns = [
	["measureId", "string"],
	["unit", "string"],
	["datasetId", "string"],
	["geography", "string"],
	["boundaryYear", "int32"],
	["period", "string"],
	["areaCode", "string"],
	["sourceAreaCode", "string"],
	["value", "double"],
	["category", "string"],
	["status", "string"],
	["lowerBound", "double"],
	["upperBound", "double"],
] as const;

/** Flat downloads contain the named measure, including null cells in shared tables. */
const csvCell = (value: string | number | null) =>
	value === null ? "" : `"${String(value).replaceAll('"', '""')}"`;

const csvHeader = `${columns.map(([name]) => csvCell(name)).join(",")}\r\n`;

// A long source partition can hold hundreds of thousands of rows. Encode
// their text in batches so the whole partition does not live as JS strings.
class ObservationCsv {
	private rows = [csvHeader];
	private chunks: Buffer[] = [];
	recordCount = 0;

	append(row: string) {
		this.rows.push(row);
		if (++this.recordCount % 2048 === 0) this.flush();
	}

	private flush() {
		if (this.rows.length === 0) return;
		this.chunks.push(Buffer.from(this.rows.join("")));
		this.rows.length = 0;
	}

	body() {
		this.flush();
		const body =
			this.chunks.length === 1
				? this.chunks[0]!
				: Buffer.concat(this.chunks);
		this.chunks.length = 0;
		return body;
	}
}

function optionalColumn(
	index: number,
	values: ParquetColumn["values"],
): ParquetColumn {
	const [name, type] = columns[index]!;
	return { name, type, optional: true, values };
}

type TableDownloadColumns = {
	columns: ParquetColumn[];
	csvKeys: string[];
	csvObserved: string;
};

const tableDownloadColumns = new WeakMap<
	MeasureTableArtifact,
	Map<string, TableDownloadColumns>
>();
const writeParquet = createParquetEncoder();

function tableProjection(
	table: MeasureTableArtifact,
	entry: BulkExport,
	unit: string,
) {
	const measureIndex = table.measures.indexOf(entry.measureId);
	if (measureIndex === -1)
		throw new Error(`${table.id} does not serve ${entry.measureId}`);
	const count = table.records.length;
	const metadata = [
		entry.datasetId,
		entry.sourceGeography.type,
		entry.sourceGeography.boundaryYear,
	] as const;
	const key = JSON.stringify(metadata);
	let layouts = tableDownloadColumns.get(table);
	if (!layouts) {
		layouts = new Map();
		tableDownloadColumns.set(table, layouts);
	}
	let common = layouts.get(key);
	if (!common) {
		const codes = table.records.map(([code]) => code);
		const period = csvCell(table.period);
		const empty = Array<null>(count).fill(null);
		const shared = [
			optionalColumn(2, Array<string>(count).fill(entry.datasetId)),
			optionalColumn(
				3,
				Array<string>(count).fill(entry.sourceGeography.type),
			),
			optionalColumn(
				4,
				Array<number>(count).fill(entry.sourceGeography.boundaryYear),
			),
			optionalColumn(5, Array<string>(count).fill(table.period)),
			optionalColumn(6, codes),
			optionalColumn(7, empty),
			optionalColumn(9, empty),
			optionalColumn(10, Array<string>(count).fill("observed")),
			optionalColumn(11, empty),
			optionalColumn(12, empty),
		];
		common = {
			columns: shared,
			csvKeys: codes.map((code) => `${period},${csvCell(code)},,`),
			csvObserved: `,,${csvCell("observed")},,\r\n`,
		};
		layouts.set(key, common);
	}
	const prefix = [entry.measureId, unit, ...metadata].map(csvCell).join(",");
	const values = table.records.map(
		(row) => (row[measureIndex + 1] as number | null | undefined) ?? null,
	);
	const csv = new ObservationCsv();
	let previous: number | null | undefined;
	let cell = "";
	for (let index = 0; index < count; index++) {
		const value = values[index]!;
		if (value !== previous) {
			cell = csvCell(value);
			previous = value;
		}
		csv.append(
			`${prefix},${common.csvKeys[index]}${cell}${common.csvObserved}`,
		);
	}
	return {
		csv,
		parquetColumns: [
			optionalColumn(0, Array<string>(count).fill(entry.measureId)),
			optionalColumn(1, Array<string>(count).fill(unit)),
			...common.columns.slice(0, 6),
			optionalColumn(8, values),
			...common.columns.slice(6),
		],
	};
}

function periodProjection(
	entry: BulkExport,
	artifact: Exclude<DownloadArtifact, MeasureTableArtifact>,
	unit: string,
) {
	const constants = [
		entry.measureId,
		unit,
		entry.datasetId,
		entry.sourceGeography.type,
		entry.sourceGeography.boundaryYear,
	];
	const prefix = constants.map(csvCell).join(",");
	const values: Array<Array<string | number | null>> = columns
		.slice(constants.length)
		.map(() => []);
	const csv = new ObservationCsv();
	const previous: Array<string | number | null> = [];
	const cells: string[] = [];
	const add = (period: string, record: MeasureObservation) => {
		const numeric = "value" in record;
		const interval =
			"confidenceInterval" in record
				? record.confidenceInterval
				: undefined;
		const row = [
			period,
			record.areaCode,
			"sourceAreaCode" in record ? (record.sourceAreaCode ?? null) : null,
			numeric ? record.value : null,
			"category" in record ? record.category : null,
			record.status,
			interval?.lower ?? null,
			interval?.upper ?? null,
		];
		for (let index = 0; index < row.length; index++) {
			const value = row[index]!;
			values[index]!.push(value);
			if (cells[index] === undefined || previous[index] !== value) {
				cells[index] = csvCell(value);
				previous[index] = value;
			}
		}
		csv.append(`${prefix},${cells.join(",")}\r\n`);
	};
	for (const { period, records } of artifact.periods)
		for (const record of records) add(period, record);
	const { recordCount } = csv;
	const parquetColumns: ParquetColumn[] = columns.map(
		([name, type], index) => ({
			name,
			type,
			optional: true,
			values:
				index < constants.length
					? Array<string | number>(recordCount).fill(
							constants[index]!,
						)
					: values[index - constants.length]!,
		}),
	);
	return { csv, parquetColumns };
}

export const compileObservationDownloads = (
	publicDirectory: string,
	entry: BulkExport,
	artifact: DownloadArtifact,
	unit: string,
): ObservationDownload[] => {
	const { csv, parquetColumns } = isMeasureTable(artifact)
		? tableProjection(artifact, entry, unit)
		: periodProjection(entry, artifact, unit);
	const parquet = writeParquet({
		columns: parquetColumns,
		metadata: {
			"uk-data-atlas": JSON.stringify({
				schemaVersion: 1,
				sourceContentHash: entry.contentHash,
				provenance: entry.provenance,
			}),
		},
	});
	mkdirSync(join(publicDirectory, "exports"), { recursive: true });
	const csvBody = csv.body();
	// CSV is stored gzipped: it shrinks about twentyfold, and is sent as stored
	// to a client that accepts gzip and decoded for one that does not.
	const csvGzipped = gzipSync(csvBody, { level: 9 });
	const csvArtifact = `exports/${entry.id}.csv.gz`;
	writeFileSync(join(publicDirectory, csvArtifact), csvGzipped);
	// The uncompressed file an earlier build wrote, now replaced.
	rmSync(join(publicDirectory, `exports/${entry.id}.csv`), { force: true });
	const parquetArtifact = `exports/${entry.id}.parquet`;
	writeFileSync(join(publicDirectory, parquetArtifact), parquet);
	return [
		{
			format: "csv",
			artifact: csvArtifact,
			href: `${entry.href}?format=csv`,
			bytes: csvBody.length,
			contentHash: sha256(csvBody),
			gzipBytes: csvGzipped.length,
		},
		{
			format: "parquet",
			artifact: parquetArtifact,
			href: `${entry.href}?format=parquet`,
			bytes: parquet.length,
			contentHash: sha256(parquet),
		},
	];
};
