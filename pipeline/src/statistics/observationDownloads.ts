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
import { writeParquet, type ParquetColumn } from "@uk-data-atlas/artifacts";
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

export const compileObservationDownloads = (
	publicDirectory: string,
	entry: BulkExport,
	artifact: DownloadArtifact,
	unit: string,
): ObservationDownload[] => {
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
	const csvRows = [`${columns.map(([name]) => csvCell(name)).join(",")}\r\n`];
	const previous: Array<string | number | null> = [];
	const cells: string[] = [];
	const add = (
		period: string,
		record:
			| MeasureObservation
			| { areaCode: string; value: number | null; status: "observed" },
	) => {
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
		csvRows.push(`${prefix},${cells.join(",")}\r\n`);
	};
	if (isMeasureTable(artifact)) {
		const index = artifact.measures.indexOf(entry.measureId);
		if (index === -1)
			throw new Error(`${artifact.id} does not serve ${entry.measureId}`);
		const column = index + 1;
		for (const row of artifact.records)
			add(artifact.period, {
				areaCode: row[0],
				value: (row[column] as number | null | undefined) ?? null,
				status: "observed",
			});
	} else {
		for (const { period, records } of artifact.periods)
			for (const record of records) add(period, record);
	}
	const recordCount = csvRows.length - 1;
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
	const csvBody = Buffer.from(csvRows.join(""));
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
