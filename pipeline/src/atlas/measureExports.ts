import { rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isMainThread, parentPort, workerData } from "node:worker_threads";
import {
	measureSeriesSourceKey,
	type DataCatalog,
	type StatisticsReadPath,
} from "@uk-data-atlas/measures";
import { sha256Hex } from "../lib/hash.ts";
import { compileObservationDownloads } from "../statistics/observationDownloads.ts";
import {
	compileMeasureDownloads,
	compileUncachedMeasureDownloads,
} from "../statistics/measureDownloads.ts";
import {
	cacheDownload,
	usableDownload,
	type CachedDownload,
} from "../statistics/exportDownloadReuse.ts";
import { measureStatisticsSelections } from "../statistics/measureStatisticsSelections.ts";
import { indexStatisticsPeriods } from "../statistics/statisticsExport.ts";
import { statisticsArtifactReader } from "../statistics/statisticsArtifacts.ts";
import { writeObservationSnapshot } from "../statistics/observationSnapshot.ts";
import { createMeasureSourceExporter } from "./exportManifest.ts";

/**
 * Keep measures that share a wide table on one worker, even when they also
 * share another table with different measures. Single-source work can still
 * be claimed independently.
 */
export function groupMeasureExports(
	catalog: DataCatalog,
	readPath: StatisticsReadPath,
) {
	const parents = catalog.measures.map((_, index) => index);
	const root = (index: number) => {
		while (parents[index] !== index) {
			parents[index] = parents[parents[index]!]!;
			index = parents[index]!;
		}
		return index;
	};
	const owners = new Map<string, number>();
	for (const [index, measure] of catalog.measures.entries()) {
		if (!measure.series) continue;
		for (const source of measure.sources) {
			const selector =
				readPath.series?.[
					measureSeriesSourceKey(measure.series, source)
				];
			if (selector && "kind" in selector) {
				const key = JSON.stringify(selector);
				const owner = owners.get(key);
				if (owner === undefined) owners.set(key, index);
				else parents[root(index)] = root(owner);
			}
		}
	}
	const groups = new Map<number, { indices: number[]; records: number }>();
	for (const [index, measure] of catalog.measures.entries()) {
		const parent = root(index);
		let group = groups.get(parent);
		if (!group) {
			group = { indices: [], records: 0 };
			groups.set(parent, group);
		}
		group.indices.push(index);
		for (const source of measure.sources)
			group.records +=
				source.coverage.recordCount * source.periods.length;
	}
	// Claim the expensive groups first so a large table does not leave
	// one worker idle at the end.
	return [...groups.values()]
		.sort((left, right) => right.records - left.records)
		.map(({ indices }) => indices);
}

export type ExportWork = {
	groups: number[][];
	catalog: DataCatalog;
	readPath: StatisticsReadPath;
	databasePath: string;
	publicDirectory: string;
	scratch: string;
	snapshotDirectory: string | undefined;
	writerKey: string | undefined;
	previous: Record<string, CachedDownload>;
	cursor: Int32Array<SharedArrayBuffer>;
};

export async function compileMeasureExports(work: ExportWork) {
	const { catalog, groups, publicDirectory, cursor, writerKey, previous } =
		work;
	const database = new DatabaseSync(work.databasePath, { readOnly: true });
	const identities = Object.fromEntries(
		catalog.measures.flatMap(({ id, series }) =>
			series ? [[id, series]] : [],
		),
	);
	const cache: Array<[string, CachedDownload]> = [];
	const snapshot =
		work.snapshotDirectory === undefined
			? undefined
			: writeObservationSnapshot(work.snapshotDirectory);
	const results = [];
	let reused = 0;
	let downloadCount = 0;
	try {
		indexStatisticsPeriods(database);
		const tables = new Map<string, string>();
		const readArtifact = statisticsArtifactReader(
			database,
			catalog,
			work.readPath,
			tables,
			snapshot,
		);
		const download: Parameters<typeof createMeasureSourceExporter>[1] = (
			content,
			entry,
			artifact,
			unit,
		) => {
			downloadCount++;
			if (writerKey === undefined)
				return compileObservationDownloads(
					publicDirectory,
					entry,
					artifact,
					unit,
				);
			const stem = `exports/${entry.id}`;
			const key = sha256Hex(
				JSON.stringify([writerKey, entry, unit, sha256Hex(content)]),
			);
			const prior = previous[stem];
			if (
				prior?.key === key &&
				usableDownload(publicDirectory, prior, stem)
			) {
				reused++;
				rmSync(join(publicDirectory, `${stem}.csv`), {
					force: true,
				});
				cache.push([stem, prior]);
				return prior.formats;
			}
			const formats = compileObservationDownloads(
				publicDirectory,
				entry,
				artifact,
				unit,
			);
			cache.push([stem, cacheDownload(publicDirectory, key, formats)]);
			return formats;
		};
		for (
			let group = Atomics.add(cursor, 0, 1);
			group < groups.length;
			group = Atomics.add(cursor, 0, 1)
		) {
			const compileSourceExports = createMeasureSourceExporter(
				readArtifact,
				download,
			);
			for (const index of groups[group]!) {
				const sources = compileSourceExports(catalog.measures[index]!);
				results.push({ index, sources });
			}
			tables.clear();
		}
		// Canonical exports can run on either worker. Keep their queue
		// separate so a large source table does not pin the unrelated queries.
		for (
			let index = Atomics.add(cursor, 1, 1);
			index < catalog.measures.length;
			index = Atomics.add(cursor, 1, 1)
		) {
			const measure = catalog.measures[index]!;
			const selection = measureStatisticsSelections(
				database,
				measure,
				work.readPath,
				identities,
			);
			let canonical;
			if (selection) {
				const stem = `exports/measures/${measure.id}`;
				const prior = previous[stem];
				downloadCount++;
				const record =
					writerKey === undefined
						? {
								formats: await compileUncachedMeasureDownloads(
									database,
									publicDirectory,
									measure.id,
									selection,
									work.scratch,
								),
							}
						: await compileMeasureDownloads(
								database,
								publicDirectory,
								measure.id,
								selection,
								work.scratch,
								writerKey,
								prior,
							);
				if ("key" in record) {
					if (record === prior) reused++;
					cache.push([stem, record]);
				}
				canonical = {
					measureId: measure.id,
					formats: record.formats,
				};
			}
			if (canonical) results.push({ index, canonical });
		}
		return {
			results,
			cache,
			reused,
			downloadCount,
			snapshotEntries: snapshot?.entries,
		};
	} catch (error) {
		Atomics.store(cursor, 0, groups.length);
		Atomics.store(cursor, 1, catalog.measures.length);
		throw error;
	} finally {
		database.close();
	}
}

if (!isMainThread && parentPort && workerData?.role === "measure-exports") {
	parentPort.postMessage(await compileMeasureExports(workerData.work));
}
