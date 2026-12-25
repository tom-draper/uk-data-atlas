import type {
	StatisticsArtifact,
	StatisticsReadPath,
	StatisticsSelector,
	StatisticsTableSelector,
} from "./atlasStatisticsObservations.ts";
import {
	readObservedAreas,
	readStatisticsObservationText,
	readStatisticsPage,
	rebuildStatisticsPeriods,
	statisticsTableColumn,
} from "./atlasStatisticsObservations.ts";
import {
	databaseGeneration,
	openReadOnlyDatabase,
} from "@uk-data-atlas/atlas-db";
import { WeightedCache } from "@uk-data-atlas/geography";
import { measureSeriesSourceKey } from "./measureDimensions.ts";
import type {
	DataCatalog,
	AnyMeasureObservationArtifact,
	MeasureObservationArtifact,
	MeasureObservation,
	PopulationObservation,
	SourceGeography,
} from "./dataCatalog.ts";

import { isMeasureTable, type MeasureTableArtifact } from "./measureTable.ts";

/** The table each measure's view was taken from. */
const tableOfView = new WeakMap<object, MeasureTableArtifact>();

/** What each lazily read view reads, and so stands for, when asked. */
const loaderOfView = new WeakMap<object, () => AnyMeasureObservationArtifact>();
const textOfView = new WeakMap<object, () => string>();

/** Exact stored bytes for a lazy SQLite artifact, including shared tables. */
export const observationTextOf = (artifact: object): string | undefined =>
	textOfView.get(artifact)?.();

import { registerPeriodRecordLookup } from "./periodRecordLookup.ts";
import {
	registerIndexedPeriods,
	registerObservedAreas,
} from "./observationArtifacts.ts";

/** Each table's rows by area code, built the first time any measure asks. */
const rowsByCode = new WeakMap<
	MeasureTableArtifact,
	Map<string, MeasureTableArtifact["records"][number]>
>();

const rowsOf = (table: MeasureTableArtifact) => {
	let rows = rowsByCode.get(table);
	if (!rows) {
		rows = new Map();
		// The first row for a code wins, as a scan of the records would find it.
		for (const row of table.records)
			if (!rows.has(row[0])) rows.set(row[0], row);
		rowsByCode.set(table, rows);
	}
	return rows;
};

/**
 * The table a measure's observations were read from, where they came from
 * one: a download of them is the whole table, which is the artifact read.
 */
export const observationTableOf = (
	artifact: object,
): MeasureTableArtifact | undefined =>
	tableOfView.get(loaderOfView.get(artifact)?.() ?? artifact);

/**
 * Records built from tables, by the period that serves them. A table can serve
 * dozens of measures, each as large as the table, so what is kept is limited
 * by the records it holds, at some 70 bytes each. A WeakRef would not do: it
 * keeps its target until the running job ends, and a build stage is one job.
 */
const MAX_TABLE_RECORDS = 500_000;
const recordsOfPeriod = new WeightedCache<object, PopulationObservation[]>(
	MAX_TABLE_RECORDS,
);

/**
 * One measure's observations as a table serves them, shaped like any other
 * observation artifact. The records are built when read, and rebuilt if they
 * have since been dropped. The content hash is the table's, since that is the
 * artifact read.
 */
export const tableMeasureObservations = (
	table: MeasureTableArtifact,
	measureId: string,
): MeasureObservationArtifact => {
	const column = table.measures.indexOf(measureId);
	if (column === -1)
		throw new Error(`${table.id} does not serve ${measureId}`);
	const period = {
		period: table.period,
		get records(): PopulationObservation[] {
			const kept = recordsOfPeriod.get(period);
			if (kept) return kept;
			const records: PopulationObservation[] = [];
			for (const row of table.records) {
				const value = row[column + 1];
				if (typeof value === "number")
					records.push({
						areaCode: row[0],
						value,
						status: "observed",
					});
			}
			recordsOfPeriod.set(period, records, records.length + 1);
			return records;
		},
	};
	registerPeriodRecordLookup(period, (areaCode) => {
		const value = rowsOf(table).get(areaCode)?.[column + 1];
		return typeof value === "number"
			? { areaCode, value, status: "observed" }
			: undefined;
	});
	const view: MeasureObservationArtifact = {
		schemaVersion: 1,
		contentHash: table.contentHash,
		measureId,
		sourceGeography: table.sourceGeography,
		periods: [period],
	};
	tableOfView.set(view, table);
	return view;
};

export const DEFAULT_OBSERVATION_CACHE_BYTES = 64 * 1024 * 1024;

type ObservationCacheEntry = {
	text: string;
	artifact?: MeasureTableArtifact | AnyMeasureObservationArtifact;
	views: Map<string, AnyMeasureObservationArtifact>;
	bytes: number;
};

/** Budgets retained UTF-16 text plus the source JSON byte allowance for parsed views. */
export class ObservationCache {
	private readonly entries = new Map<string, ObservationCacheEntry>();
	private oversizedReads?: Map<string, ObservationCacheEntry>;
	private bytes = 0;
	/** The generation of each database the entries were read from. */
	private readonly generations = new Map<string, number>();
	private readonly indexedGenerations = new Map<string, number>();

	/** Artifacts read from the statistics tables, with what the catalogue says of each. */
	private readonly statistics = new Map<
		string,
		{
			selector: StatisticsSelector | StatisticsTableSelector;
			artifact: StatisticsArtifact;
		}
	>();

	private readonly maxBytes: typeof DEFAULT_OBSERVATION_CACHE_BYTES;
	constructor(maxBytes = DEFAULT_OBSERVATION_CACHE_BYTES) {
		this.maxBytes = maxBytes;

		if (!Number.isSafeInteger(maxBytes) || maxBytes < 0)
			throw new Error(
				"Observation cache bytes must be a non-negative safe integer",
			);
	}

	/** Entries held, and the bytes they count against the budget. */
	stats() {
		return {
			entries: this.entries.size,
			bytes: this.bytes,
			maxBytes: this.maxBytes,
		};
	}

	/** Reuse oversized artifacts during one synchronous batch of related reads. */
	withOversizedReads<Result>(read: () => Result): Result {
		if (this.oversizedReads) return read();
		this.oversizedReads = new Map();
		try {
			return read();
		} finally {
			this.oversizedReads = undefined;
		}
	}

	bindCatalogue(
		databasePath: string,
		catalog: DataCatalog,
		readPath: StatisticsReadPath,
	) {
		if (readPath.dataCatalogHash !== catalog.contentHash)
			throw new Error(
				"Statistics selectors do not match the data catalogue.",
			);
		const database = openReadOnlyDatabase(databasePath);
		try {
			const tables = database
				.prepare(
					"SELECT name FROM sqlite_schema WHERE type = 'table' AND name IN ('series', 'observation')",
				)
				.all();
			if (tables.length !== 2)
				throw new Error("Missing statistics tables in atlas database.");
			if (
				database
					.prepare(
						"SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'series_coverage'",
					)
					.get()
			)
				this.indexedGenerations.set(databasePath, database.generation);
		} finally {
			database.release();
		}
		if (Object.keys(readPath.observations).length)
			throw new Error(
				"The statistics read path contains unsupported observation artifacts.",
			);
		const seriesKeys = new Set<string>();
		for (const measure of catalog.measures)
			for (const source of measure.sources) {
				const identity = measure.series;
				if (!identity)
					throw new Error(
						`Missing series identity for ${measure.id}.`,
					);
				const key = measureSeriesSourceKey(identity, source);
				const selector = readPath.series?.[key];
				if (!selector)
					throw new Error(`Missing statistics selector for ${key}.`);
				seriesKeys.add(key);
				this.statistics.set(`${databasePath}:${key}`, {
					selector,
					artifact: {
						measureId: measure.id,
						sourceGeography: source.sourceGeography,
						periods: source.periods,
					},
				});
			}
		if (readPath.series)
			for (const key of Object.keys(readPath.series))
				if (!seriesKeys.has(key))
					throw new Error(
						`Unexpected statistics series selector: ${key}.`,
					);
	}

	/** Whether an artifact is read from the statistics tables. */
	readsStatistics(databasePath: string, artifactName: string) {
		return this.statistics.has(`${databasePath}:${artifactName}`);
	}

	/** Bind a compiled export's provenance to the database generation it describes. */
	registerIndexedRead(
		view: object,
		databasePath: string,
		key: string,
		contentHash: string,
	) {
		const { selector, artifact } = this.statistics.get(
			`${databasePath}:${key}`,
		)!;
		const table = "kind" in selector;
		const column = table
			? statisticsTableColumn(selector, artifact.measureId)
			: selector;
		if (!column || column.contest) return;
		const generation = this.indexedGenerations.get(databasePath);
		if (generation === undefined) return;
		registerObservedAreas(view, (period) =>
			artifact.periods.includes(period) &&
			databaseGeneration(databasePath) === generation
				? readObservedAreas(databasePath, column, period, table)
				: undefined,
		);
		if (column.absentAsZero) return;
		// A series request asks about the same area in each available period.
		let lastArea: string | undefined;
		let lastRecords: Map<string, MeasureObservation>;
		const fullRecord = (period: string, areaCode: string) =>
			this.read(databasePath, key)
				.periods.find((held) => held.period === period)
				?.records.find((record) => record.areaCode === areaCode);
		const storedCodes = new Map<string, string[]>();
		for (const [stored, served] of Object.entries(
			column.servedCodes ?? {},
		)) {
			const codes = storedCodes.get(served.areaCode) ?? [];
			codes.push(stored);
			storedCodes.set(served.areaCode, codes);
		}
		registerIndexedPeriods(view, (period) => {
			if (
				!artifact.periods.includes(period) ||
				databaseGeneration(databasePath) !== generation
			)
				return undefined;
			return {
				contentHash,
				numeric: true,
				recordFor(areaCode) {
					if (lastArea !== areaCode) {
						const codes = [...(storedCodes.get(areaCode) ?? [])];
						if (!Object.hasOwn(column.servedCodes ?? {}, areaCode))
							codes.push(areaCode);
						const connection = openReadOnlyDatabase(databasePath);
						try {
							const records = new Map<
								string,
								MeasureObservation
							>();
							const periods = codes.length
								? rebuildStatisticsPeriods(
										connection,
										column,
										artifact,
										codes,
									)
								: [];
							for (const result of periods) {
								// A remap can collide with another stored code. Use the
								// artifact's first record in that case, as before.
								const record =
									result.records.length > 1
										? fullRecord(result.period, areaCode)
										: result.records[0];
								if (!record) continue;
								if (!table)
									records.set(
										result.period,
										record as MeasureObservation,
									);
								else if (
									"value" in record &&
									typeof record.value === "number"
								)
									records.set(result.period, {
										areaCode,
										value: record.value,
										status: "observed",
									});
							}
							lastRecords = records;
							lastArea = areaCode;
						} finally {
							connection.release();
						}
					}
					return lastRecords.get(period);
				},
				pageFrom(areaCode, limit) {
					const connection = openReadOnlyDatabase(databasePath);
					try {
						return readStatisticsPage(
							connection,
							column,
							period,
							areaCode,
							limit,
							table,
						) as MeasureObservation[] | undefined;
					} finally {
						connection.release();
					}
				},
			};
		});
	}

	has(databasePath: string, artifactName: string): boolean {
		return this.statistics.has(`${databasePath}:${artifactName}`);
	}

	text(databasePath: string, artifactName: string): string {
		return this.entry(databasePath, artifactName).text;
	}

	private entry(
		databasePath: string,
		artifactName: string,
	): ObservationCacheEntry {
		const source = this.statistics.get(`${databasePath}:${artifactName}`);
		if (!source)
			throw new Error(`Missing statistics selector for ${artifactName}.`);
		const { selector, artifact } = source;
		const path =
			"kind" in selector
				? `${databasePath}:table:${selector.id}`
				: `${databasePath}:${artifactName}`;
		this.dropReplaced(databasePath);
		const oversized = this.oversizedReads?.get(path);
		if (oversized) return oversized;
		let entry = this.entries.get(path);
		if (entry) {
			this.entries.delete(path);
			this.entries.set(path, entry);
		} else {
			const text = readStatisticsObservationText(
				databasePath,
				selector,
				artifact,
			);
			entry = {
				text,
				views: new Map(),
				bytes: Buffer.byteLength(text) + text.length * 2,
			};
			if (entry.bytes <= this.maxBytes) {
				while (this.bytes + entry.bytes > this.maxBytes) {
					const oldest = this.entries.keys().next().value!;
					this.bytes -= this.entries.get(oldest)!.bytes;
					this.entries.delete(oldest);
				}
				this.entries.set(path, entry);
				this.bytes += entry.bytes;
			} else this.oversizedReads?.set(path, entry);
		}
		return entry;
	}

	/** Forget what was read from a database file that has been replaced. */
	private dropReplaced(databasePath: string) {
		const generation = databaseGeneration(databasePath);
		if (this.generations.get(databasePath) === generation) return;
		this.generations.set(databasePath, generation);
		for (const key of this.oversizedReads?.keys() ?? [])
			if (key.startsWith(`${databasePath}:`))
				this.oversizedReads?.delete(key);
		for (const [key, entry] of this.entries)
			if (key.startsWith(`${databasePath}:`)) {
				this.entries.delete(key);
				this.bytes -= entry.bytes;
			}
	}

	read(
		databasePath: string,
		artifactName: string,
	): AnyMeasureObservationArtifact {
		const entry = this.entry(databasePath, artifactName);
		const { measureId } = this.statistics.get(
			`${databasePath}:${artifactName}`,
		)!.artifact;
		const artifact: MeasureTableArtifact | AnyMeasureObservationArtifact =
			entry.artifact ?? JSON.parse(entry.text);
		entry.artifact = artifact;
		if (!isMeasureTable(artifact)) return artifact;
		let view = entry.views.get(measureId);
		if (!view) {
			view = tableMeasureObservations(artifact, measureId);
			entry.views.set(measureId, view);
		}
		return view;
	}
}

/**
 * A measure source's observations that are read when first used, shaped like
 * the artifact they stand for. What the catalogue already says (the measure
 * and the source's geography) is held up front, so finding the artifact for a
 * request reads nothing; its content hash and periods use the shared cache.
 * Reading every artifact before listening cost seconds of start-up and held
 * every measure in memory, though a request touches few of them. A missing
 * artifact still stops the server starting; one that is malformed or does not
 * match the catalogue is refused when read.
 */
export const lazySourceObservations = (
	databasePath: string,
	artifactName: string,
	measureId: string,
	sourceGeography: SourceGeography,
	cache: ObservationCache = new ObservationCache(),
): AnyMeasureObservationArtifact => {
	const path = `${databasePath}:${artifactName}`;
	if (!cache.has(databasePath, artifactName))
		throw new Error(`Missing measure observations at ${path}`);
	const load = () => {
		const observations = cache.read(databasePath, artifactName);
		if (
			observations.schemaVersion !== 1 ||
			observations.measureId !== measureId ||
			observations.sourceGeography.type !== sourceGeography.type ||
			observations.sourceGeography.boundaryYear !==
				sourceGeography.boundaryYear ||
			!Array.isArray(observations.periods)
		)
			throw new Error(`Invalid measure observations at ${path}`);
		return observations;
	};
	// Keys are in an artifact's own order, which its content hash depends on
	// where the artifact is hashed as it was written.
	const view: AnyMeasureObservationArtifact = {
		schemaVersion: 1,
		get contentHash() {
			return load().contentHash;
		},
		measureId,
		sourceGeography,
		get periods() {
			return load().periods;
		},
	} as AnyMeasureObservationArtifact;
	loaderOfView.set(view, load);
	textOfView.set(view, () => cache.text(databasePath, artifactName));
	return view;
};
